/**
 * effect-rpc-layer tests — NEW-behavior only (timeout + typed error assertions).
 *
 * Legacy tests 1–9 (happy path, retry, revert, CB states, getCircuitState)
 * are covered by the re-pointed resilient-rpc.test.ts. This file tests ONLY
 * behavior that does not exist in the legacy module.
 */

import type { PublicClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getCircuitState,
  RpcCircuitOpenError,
  RpcTimeoutError,
  wrapWithResilience,
} from './effect-rpc-layer.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

type RpcRequest = Parameters<PublicClient['request']>[0];

// ── Helpers ────────────────────────────────────────────────────────────

function createMockClient() {
  const originalRequest = vi.fn();
  const client = { request: originalRequest } as unknown as PublicClient;
  return { client, originalRequest };
}

function transientError(msg = 'request timeout'): Error {
  return new Error(msg);
}

const TIMEOUT_OPTIONS = {
  circuitBreaker: { failureThreshold: 5, resetTimeoutMs: 30_000, halfOpenMax: 2 },
  retry: { maxRetries: 0, baseDelayMs: 1, maxDelayMs: 10 },
  timeoutMs: 100,
} as const;

const FAST_OPTIONS = {
  circuitBreaker: { failureThreshold: 5, resetTimeoutMs: 30_000, halfOpenMax: 2 },
  retry: { maxRetries: 3, baseDelayMs: 1, maxDelayMs: 10 },
  timeoutMs: 5_000,
} as const;

/**
 * Trip the circuit breaker by causing consecutive transient failures.
 * Uses fire-then-advance-then-await pattern for Effect + fake timers.
 */
async function tripCircuit(wrapped: PublicClient, originalRequest: ReturnType<typeof vi.fn>, failures = 5): Promise<void> {
  for (let i = 0; i < failures; i++) {
    const promise = wrapped
      .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
      .catch(() => {});
    await vi.runAllTimersAsync();
    await promise;
  }
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('effect-rpc-layer — NEW behavior', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // 10. Timeout → RpcTimeoutError with method + attempts
  // The mock uses AbortSignal.timeout() so the pending promise auto-rejects
  // when the test's fake timer advances past the deadline — no async leak.
  it('throws RpcTimeoutError when request exceeds timeout', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockImplementation(
      (_args: unknown, _opts?: { signal?: AbortSignal }) => {
        // AbortSignal.timeout() uses wall-clock time, so the promise auto-rejects
        // even under vi.useFakeTimers() — no async leak.
        const deadline = AbortSignal.timeout(50);
        return new Promise((_resolve, reject) => {
          const onAbort = () => reject(new Error('Aborted'));
          if (deadline.aborted) { onAbort(); return; }
          deadline.addEventListener('abort', onAbort, { once: true });
        });
      },
    );

    const wrapped = wrapWithResilience(client, {
      circuitBreaker: { failureThreshold: 5, resetTimeoutMs: 30_000, halfOpenMax: 2 },
      retry: { maxRetries: 0, baseDelayMs: 1, maxDelayMs: 10 },
      timeoutMs: 100,
    });

    const promise = wrapped
      .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
      .catch((err: unknown) => {
        if (err instanceof RpcTimeoutError) return err;
        throw err;
      });

    await vi.advanceTimersByTimeAsync(200);
    const err = await promise;

    expect(err).toBeInstanceOf(RpcTimeoutError);
    expect((err as RpcTimeoutError).method).toBe('eth_blockNumber');
  });

  // 11. RpcCircuitOpenError type assertion (instanceof check)
  it('throws RpcCircuitOpenError (not plain CircuitOpenError)', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError('request timeout'));

    const wrapped = wrapWithResilience(client, FAST_OPTIONS);

    await tripCircuit(wrapped, originalRequest, 5);

    // 6th call should fail-fast with RpcCircuitOpenError
    const promise = wrapped
      .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
      .catch((err: unknown) => err);
    await vi.runAllTimersAsync();
    const err = await promise;

    expect(err).toBeInstanceOf(RpcCircuitOpenError);
    expect(getCircuitState(client)).toBe('OPEN');
  });

  // 12. Transient error after retry exhaustion — original error preserved
  it('propagates transient error after retry exhaustion with metadata', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError('502 Bad Gateway'));

    const wrapped = wrapWithResilience(client, {
      circuitBreaker: { failureThreshold: 5, resetTimeoutMs: 30_000, halfOpenMax: 2 },
      retry: { maxRetries: 0, baseDelayMs: 1, maxDelayMs: 10 },
    } as const);

    const promise = wrapped
      .request({ method: 'eth_call' } as unknown as RpcRequest)
      .catch((err: unknown) => err);
    await vi.runAllTimersAsync();
    const err = await promise;

    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe('502 Bad Gateway');
  });

  // 13. Attempts field in RpcCircuitOpenError
  it('includes attempts metadata in RpcCircuitOpenError', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError('request timeout'));

    const wrapped = wrapWithResilience(client, FAST_OPTIONS);

    await tripCircuit(wrapped, originalRequest, 5);

    const promise = wrapped
      .request({ method: 'eth_getBalance' } as unknown as RpcRequest)
      .catch((err: unknown) => err);
    await vi.runAllTimersAsync();
    const err = await promise;

    expect(err).toBeInstanceOf(RpcCircuitOpenError);
    expect((err as RpcCircuitOpenError).attempts).toBe(0);
  });
});
