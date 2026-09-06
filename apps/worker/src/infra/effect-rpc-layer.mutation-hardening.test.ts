/**
 * effect-rpc-layer.ts — mutation hardening (F4 pass 2).
 *
 * Targets surviving mutations:
 *   - CB state machine: CLOSED threshold, HALF_OPEN transitions, probe limits
 *   - retryRequest: attemptsRef counter, non-retryable error bypass
 *   - buildFetchOpts: signal merging
 *   - wrapWithTimeout: abort on timeout, RpcTimeoutError metadata
 *   - resolveResilienceOptions: ?? defaults
 */
import type { PublicClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCircuitState, RpcTimeoutError, wrapWithResilience } from './effect-rpc-layer.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

type RpcRequest = Parameters<PublicClient['request']>[0];

function createMockClient() {
  const originalRequest = vi.fn();
  const client = { request: originalRequest } as unknown as PublicClient;
  return { client, originalRequest };
}

function transientError(msg = 'ECONNRESET'): Error {
  return new Error(msg);
}

function revertError(): Error {
  const err = new Error('ContractFunctionRevertedError: insufficient balance');
  err.name = 'ContractFunctionRevertedError';
  return err;
}

describe('effect-rpc-layer — mutation hardening (F4)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // M1: CLOSED + (threshold-1) stays CLOSED — kills EqualityOperator L92 >=
  it('M1: CLOSED + (threshold-1) failures stays CLOSED', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError());
    const threshold = 3;
    const wrapped = wrapWithResilience(client, {
      circuitBreaker: { failureThreshold: threshold, resetTimeoutMs: 30_000, halfOpenMax: 2 },
      retry: { maxRetries: 0, baseDelayMs: 1 },
    });
    for (let i = 0; i < threshold - 1; i++) {
      const p = wrapped
        .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
        .catch(() => {});
      await vi.runAllTimersAsync();
      await p;
    }
    expect(getCircuitState(client)).toBe('CLOSED');
  });

  // M2: HALF_OPEN probe failure reopens — kills ConditionalExpression L88
  it('M3: HALF_OPEN + probe failure reopens immediately', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError());
    const wrapped = wrapWithResilience(client, {
      circuitBreaker: { failureThreshold: 2, resetTimeoutMs: 30_000, halfOpenMax: 2 },
      retry: { maxRetries: 0, baseDelayMs: 1 },
    });
    for (let i = 0; i < 2; i++) {
      const p = wrapped
        .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
        .catch(() => {});
      await vi.runAllTimersAsync();
      await p;
    }
    expect(getCircuitState(client)).toBe('OPEN');
    await vi.advanceTimersByTimeAsync(30_001);
    expect(getCircuitState(client)).toBe('HALF_OPEN');
    const probe = wrapped
      .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
      .catch(() => {});
    await vi.runAllTimersAsync();
    await probe;
    expect(getCircuitState(client)).toBe('OPEN');
  });

  // M6: Non-retryable error is NOT retried — kills ConditionalExpression L145, ArrowFunction L145
  it('M6: non-retryable error fails immediately (no retry)', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(revertError());
    const wrapped = wrapWithResilience(client, {
      circuitBreaker: { failureThreshold: 5, resetTimeoutMs: 30_000, halfOpenMax: 2 },
      retry: { maxRetries: 3, baseDelayMs: 1 },
    });
    const err = await wrapped
      .request({ method: 'eth_call' } as unknown as RpcRequest)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain('ContractFunctionRevertedError');
    // Only 1 call — no retry for non-retryable errors
    expect(originalRequest).toHaveBeenCalledTimes(1);
  });

  // M4: Retry succeeds after transient — kills ArithmeticOperator L145
  it('M7: retryable error then success (attempt counter increments)', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValueOnce(transientError()).mockResolvedValueOnce(42n);
    const wrapped = wrapWithResilience(client, {
      circuitBreaker: { failureThreshold: 5, resetTimeoutMs: 30_000, halfOpenMax: 2 },
      retry: { maxRetries: 3, baseDelayMs: 1 },
    });
    const resultPromise = wrapped.request({ method: 'eth_blockNumber' } as unknown as RpcRequest);
    await vi.runAllTimersAsync();
    const result = await resultPromise;
    expect(result).toBe(42n);
    expect(originalRequest).toHaveBeenCalledTimes(2);
  });

  // M5: Timeout → RpcTimeoutError with method — kills CallExpression L252
  it('M8: timeout fires RpcTimeoutError with correct method name', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockImplementation(
      (_args: unknown, opts?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          const t = setTimeout(() => reject(new Error('slow')), 60_000);
          const onAbort = () => {
            clearTimeout(t);
            reject(new Error('aborted'));
          };
          if (opts?.signal?.aborted) {
            onAbort();
            return;
          }
          opts?.signal?.addEventListener('abort', onAbort, { once: true });
        }),
    );
    const wrapped = wrapWithResilience(client, {
      circuitBreaker: { failureThreshold: 5, resetTimeoutMs: 30_000, halfOpenMax: 2 },
      retry: { maxRetries: 0, baseDelayMs: 1 },
      timeoutMs: 50,
    });
    const promise = wrapped
      .request({ method: 'eth_getBalance' } as unknown as RpcRequest)
      .catch((err: unknown) => {
        if (err instanceof RpcTimeoutError) return err;
        throw err;
      });
    await vi.advanceTimersByTimeAsync(200);
    const err = await promise;
    expect(err).toBeInstanceOf(RpcTimeoutError);
    expect((err as RpcTimeoutError).method).toBe('eth_getBalance');
    expect((err as RpcTimeoutError).attempts).toBeGreaterThanOrEqual(1);
  });

  // M6: Success resets failure count — kills ConditionalExpression L94
  it('M9: success resets failure count (needs more failures to re-open)', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError());
    const wrapped = wrapWithResilience(client, {
      circuitBreaker: { failureThreshold: 5, resetTimeoutMs: 30_000, halfOpenMax: 2 },
      retry: { maxRetries: 0, baseDelayMs: 1 },
    });
    for (let i = 0; i < 3; i++) {
      const p = wrapped
        .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
        .catch(() => {});
      await vi.runAllTimersAsync();
      await p;
    }
    expect(getCircuitState(client)).toBe('CLOSED');
    originalRequest.mockResolvedValueOnce(42n);
    const rp = wrapped.request({ method: 'eth_blockNumber' } as unknown as RpcRequest);
    await vi.runAllTimersAsync();
    await rp;
    for (let i = 0; i < 3; i++) {
      const p = wrapped
        .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
        .catch(() => {});
      await vi.runAllTimersAsync();
      await p;
    }
    expect(getCircuitState(client)).toBe('CLOSED');
  });

  // M7: Custom options override defaults — kills LogicalOperator L290,L291,L293
  it('M10: custom CB options override defaults', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError());
    const wrapped = wrapWithResilience(client, {
      circuitBreaker: { failureThreshold: 2, resetTimeoutMs: 5000, halfOpenMax: 1 },
      retry: { maxRetries: 0, baseDelayMs: 1 },
    });
    for (let i = 0; i < 2; i++) {
      const p = wrapped
        .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
        .catch(() => {});
      await vi.runAllTimersAsync();
      await p;
    }
    expect(getCircuitState(client)).toBe('OPEN');
    await vi.advanceTimersByTimeAsync(5001);
    expect(getCircuitState(client)).toBe('HALF_OPEN');
  });

  // M8: Caller signal passes through — kills BlockStatement L167, ArrayDeclaration L169
  it('M11: caller-provided abort signal is passed through', async () => {
    const { client, originalRequest } = createMockClient();
    const controller = new AbortController();
    originalRequest.mockImplementation((_args: unknown, opts?: { signal?: AbortSignal }) => {
      if (!opts?.signal) throw new Error('no signal');
      return Promise.resolve(42n);
    });
    const wrapped = wrapWithResilience(client, {
      circuitBreaker: { failureThreshold: 5, resetTimeoutMs: 30_000, halfOpenMax: 2 },
      retry: { maxRetries: 0, baseDelayMs: 1 },
      timeoutMs: 5000,
    });
    const result = await wrapped.request({ method: 'eth_blockNumber' } as unknown as RpcRequest, {
      signal: controller.signal,
    });
    expect(result).toBe(42n);
  });

  // M9: isTimeoutCause filters correctly — kills ConditionalExpression L221, LogicalOperator L221
  it('M12: non-timeout cause propagates through wrapWithTimeout', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError('502 Bad Gateway'));
    const wrapped = wrapWithResilience(client, {
      circuitBreaker: { failureThreshold: 5, resetTimeoutMs: 30_000, halfOpenMax: 2 },
      retry: { maxRetries: 0, baseDelayMs: 1 },
      timeoutMs: 5000,
    });
    const err = await wrapped
      .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe('502 Bad Gateway');
    expect(err).not.toBeInstanceOf(RpcTimeoutError);
  });

  // M10: resetFailureCount in CLOSED → failureCount reset — kills ConditionalExpression L101
  it('M13: probe success in HALF_OPEN transitions to CLOSED (resetFailureCount HALF_OPEN branch)', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError());
    const wrapped = wrapWithResilience(client, {
      circuitBreaker: { failureThreshold: 2, resetTimeoutMs: 30_000, halfOpenMax: 2 },
      retry: { maxRetries: 0, baseDelayMs: 1 },
    });
    for (let i = 0; i < 2; i++) {
      const p = wrapped
        .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
        .catch(() => {});
      await vi.runAllTimersAsync();
      await p;
    }
    await vi.advanceTimersByTimeAsync(30_001);
    originalRequest.mockResolvedValueOnce(42n);
    const rp = wrapped.request({ method: 'eth_blockNumber' } as unknown as RpcRequest);
    await vi.runAllTimersAsync();
    await rp;
    expect(getCircuitState(client)).toBe('CLOSED');
  });
});
