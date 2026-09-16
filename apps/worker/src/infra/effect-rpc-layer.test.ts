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

const _TIMEOUT_OPTIONS = {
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
async function tripCircuit(
  wrapped: PublicClient,
  _originalRequest: ReturnType<typeof vi.fn>,
  failures = 5,
): Promise<void> {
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
    originalRequest.mockImplementation((_args: unknown, _opts?: { signal?: AbortSignal }) => {
      // AbortSignal.timeout() uses wall-clock time, so the promise auto-rejects
      // even under vi.useFakeTimers() — no async leak.
      const deadline = AbortSignal.timeout(50);
      return new Promise((_resolve, reject) => {
        const onAbort = () => reject(new Error('Aborted'));
        if (deadline.aborted) {
          onAbort();
          return;
        }
        deadline.addEventListener('abort', onAbort, { once: true });
      });
    });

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

  // S1. Default option resolution — wrapWithResilience(client) with no options
  // exercises resolveResilienceOptions defaults: CB threshold=5, resetTimeout=30s,
  // halfOpenMax=2, maxRetries=3, baseDelayMs=200, timeoutMs=10s.
  it('uses default resilience options when none specified', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError('request timeout'));

    // Wrap with NO options — all defaults from constants
    const wrapped = wrapWithResilience(client);

    // CB should open after DEFAULT_CB_FAILURE_THRESHOLD (5) consecutive failures
    await tripCircuit(wrapped, originalRequest, 5);

    expect(getCircuitState(client)).toBe('OPEN');

    // 6th call fails fast (CB is OPEN)
    await expect(
      wrapped.request({ method: 'eth_blockNumber' } as unknown as RpcRequest),
    ).rejects.toThrow(RpcCircuitOpenError);
  });

  // S2. HALF_OPEN with halfOpenMax=1 — one probe failure re-opens the circuit
  // immediately, and the next concurrent probe is rejected.
  it('blocks second probe in HALF_OPEN when halfOpenMax=1', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError('request timeout'));

    const wrapped = wrapWithResilience(client, {
      circuitBreaker: { failureThreshold: 5, resetTimeoutMs: 30_000, halfOpenMax: 1 },
      retry: { maxRetries: 0, baseDelayMs: 1, maxDelayMs: 10 },
      timeoutMs: 5_000,
    });

    // Trip circuit to OPEN
    await tripCircuit(wrapped, originalRequest, 5);
    expect(getCircuitState(client)).toBe('OPEN');

    // Advance past resetTimeoutMs to transition to HALF_OPEN
    await vi.advanceTimersByTimeAsync(30_001);
    expect(getCircuitState(client)).toBe('HALF_OPEN');

    // First probe fails — incrementsFailureAndMaybeOpen in HALF_OPEN → state: OPEN
    const probe1 = wrapped
      .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
      .catch((err: unknown) => {
        if (err instanceof RpcCircuitOpenError) return err;
        if (err instanceof Error && /timeout|gateway/i.test(err.message)) return;
        throw err;
      });
    await vi.runAllTimersAsync();
    await probe1;

    // Circuit is back to OPEN after one probe failure (halfOpenMax=1)
    expect(getCircuitState(client)).toBe('OPEN');

    // Second probe blocked — checkCB sees OPEN (not HALF_OPEN)
    const probe2 = wrapped
      .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
      .catch((err: unknown) => {
        if (err instanceof RpcCircuitOpenError) return err;
        if (err instanceof Error && /timeout|gateway/i.test(err.message)) return;
        throw err;
      });
    await vi.runAllTimersAsync();
    const err = await probe2;

    expect(err).toBeInstanceOf(RpcCircuitOpenError);
  });

  // S3. Effect timeout path — slow rejection loses the race against Effect.timeout.
  // Effect.timeout fires → TimeoutError cause → isTimeoutCause guard → RpcTimeoutError.
  // The mock's pending promise settles under FAKE timers (60s setTimeout flushed at
  // the end of the test, or the abort signal) — deterministic, no async leak.
  it('wraps slow rejection as RpcTimeoutError via Effect timeout path', async () => {
    const { client, originalRequest } = createMockClient();

    originalRequest.mockImplementation((_args: unknown, opts?: { signal?: AbortSignal }) => {
      return new Promise((_resolve, reject) => {
        const t = setTimeout(() => reject(new Error('slow')), 60_000);
        const onAbort = () => {
          clearTimeout(t);
          reject(new Error('Connection aborted'));
        };
        if (opts?.signal?.aborted) {
          onAbort();
          return;
        }
        opts?.signal?.addEventListener('abort', onAbort, { once: true });
      });
    });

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

    // Advance past timeoutMs — Effect.timeout fires, AbortController.abort() runs,
    // mock rejects via abort signal. isTimeoutCause catches TimeoutError → RpcTimeoutError.
    await vi.advanceTimersByTimeAsync(200);
    const err = await promise;

    expect(err).toBeInstanceOf(RpcTimeoutError);
    expect((err as RpcTimeoutError).method).toBe('eth_blockNumber');

    // Flush the mock's pending 60s rejection under fake timers so the
    // underlying promise settles before the test ends — no async leak.
    await vi.advanceTimersByTimeAsync(60_001);
  });

  it('does not misclassify a forged `_tag: "TimeoutError"` as RpcTimeoutError', async () => {
    // The classification must use the public `Cause.isTimeoutError` brand check.
    // Duck-typing the private `_tag` wrapped ANY object shaped
    // { _tag: 'TimeoutError' } as RpcTimeoutError, even without the real brand.
    const { client, originalRequest } = createMockClient();
    const forged = Object.assign(new Error('forged tag'), { _tag: 'TimeoutError' });
    originalRequest.mockRejectedValue(forged);

    const wrapped = wrapWithResilience(client, _TIMEOUT_OPTIONS);
    const rejection = wrapped.request({ method: 'eth_blockNumber' } as unknown as RpcRequest);

    await expect(rejection).rejects.not.toBeInstanceOf(RpcTimeoutError);
  });
});
