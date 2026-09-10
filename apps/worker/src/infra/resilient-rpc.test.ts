/**
 * ResilientRPC integration tests — wrapWithResilience + getCircuitState.
 *
 * Chicago-school integration: uses REAL CircuitBreaker and withRetry.
 * Only the PublicClient.request method is mocked.
 *
 * Verifies: pass-through success, transient retry, revert pass-through,
 * circuit open/half-open transitions, getCircuitState accuracy.
 */

import type { PublicClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCircuitState, RpcCircuitOpenError, wrapWithResilience } from './effect-rpc-layer.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

/** Shorthand for a minimal RPC request arg (avoids complex overload signatures) */
type RpcRequest = Parameters<PublicClient['request']>[0];

// ── Helpers ────────────────────────────────────────────────────────────

/**
 * Create a minimal mock PublicClient.
 * We keep a separate reference to the spy (`originalRequest`) because
 * wrapWithResilience overwrites client.request with the resilient wrapper.
 */
function createMockClient() {
  const originalRequest = vi.fn();
  const client = { request: originalRequest } as unknown as PublicClient;
  return { client, originalRequest };
}

/** Create a transient error that isTransientError recognizes. */
function transientError(msg = 'request timeout'): Error {
  return new Error(msg);
}

/** Create a contract revert error that isTransientError does NOT match. */
function revertError(): Error {
  const err = new Error('ContractFunctionRevertedError: insufficient balance');
  err.name = 'ContractFunctionRevertedError';
  return err;
}

/** Options to make tests fast: low thresholds, minimal delays. */
const FAST_OPTIONS = {
  circuitBreaker: {
    failureThreshold: 5,
    resetTimeoutMs: 30_000,
    halfOpenMax: 2,
  },
  retry: {
    maxRetries: 3,
    baseDelayMs: 1,
    maxDelayMs: 10,
  },
} as const;

/**
 * Trip the circuit breaker to OPEN by causing consecutive transient failures.
 * Each wrapWithResilience call exhausts retries then counts as 1 CB failure.
 * Awaits each call to completion to avoid unhandled rejections.
 */
async function tripCircuit(wrapped: PublicClient, failures = 5): Promise<void> {
  for (let i = 0; i < failures; i++) {
    const promise = wrapped
      .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
      .catch((err: unknown) => {
        // Only swallow expected transient errors — re-throw unexpected ones
        if (err instanceof Error && /timeout|gateway/i.test(err.message)) return;
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          ((err as Error).name === 'CircuitOpenError' ||
            (err as Error).name === 'RpcCircuitOpenError')
        )
          return;
        throw err;
      });
    // Flush all retry sleep timers for this attempt
    await vi.runAllTimersAsync();
    await promise;
  }
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('wrapWithResilience', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // 1. Successful RPC call passes through unchanged
  it('passes through a successful RPC call unchanged', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockResolvedValue(42n);

    const wrapped = wrapWithResilience(client, FAST_OPTIONS);
    const result = await wrapped.request({ method: 'eth_blockNumber' } as unknown as RpcRequest);

    expect(result).toBe(42n);
    expect(originalRequest).toHaveBeenCalledTimes(1);
  });

  // 2. Transient error -> retried -> eventually succeeds
  it('retries transient errors and succeeds on subsequent attempt', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest
      .mockRejectedValueOnce(transientError('request timeout'))
      .mockRejectedValueOnce(transientError('502 Bad Gateway'))
      .mockResolvedValueOnce(100n);

    const wrapped = wrapWithResilience(client, FAST_OPTIONS);
    const resultPromise = wrapped.request({ method: 'eth_blockNumber' } as unknown as RpcRequest);

    // Flush all retry delays
    await vi.runAllTimersAsync();

    const result = await resultPromise;
    expect(result).toBe(100n);
    // 1 initial + 2 retries = 3 calls
    expect(originalRequest).toHaveBeenCalledTimes(3);
  });

  // 3. Contract revert error -> NOT retried, thrown immediately
  it('does not retry contract revert errors — throws immediately', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(revertError());

    const wrapped = wrapWithResilience(client, FAST_OPTIONS);

    await expect(wrapped.request({ method: 'eth_call' } as unknown as RpcRequest)).rejects.toThrow(
      'ContractFunctionRevertedError',
    );

    // Only called once — no retry
    expect(originalRequest).toHaveBeenCalledTimes(1);
  });

  // 4. After 5 consecutive transient failures -> circuit opens -> fast-fail
  it('opens circuit after 5 consecutive transient failures', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError('request timeout'));

    const wrapped = wrapWithResilience(client, FAST_OPTIONS);

    await tripCircuit(wrapped, 5);

    // 6th call should fail-fast with CircuitOpenError
    await expect(
      wrapped.request({ method: 'eth_blockNumber' } as unknown as RpcRequest),
    ).rejects.toThrow(RpcCircuitOpenError);

    expect(getCircuitState(client)).toBe('OPEN');
  });

  // 5. Circuit OPEN -> immediate rejection without calling request
  it('rejects immediately when circuit is OPEN without calling request', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError('request timeout'));

    const wrapped = wrapWithResilience(client, FAST_OPTIONS);

    await tripCircuit(wrapped, 5);

    // Record call count after tripping
    const callsAfterTripping = originalRequest.mock.calls.length;

    // Now the circuit is OPEN — request should NOT be called
    await expect(
      wrapped.request({ method: 'eth_blockNumber' } as unknown as RpcRequest),
    ).rejects.toThrow(RpcCircuitOpenError);

    // No additional calls to the underlying request
    expect(originalRequest).toHaveBeenCalledTimes(callsAfterTripping);
  });

  // 6. After resetTimeoutMs -> HALF-OPEN -> probe succeeds -> CLOSED
  it('transitions OPEN -> HALF_OPEN -> CLOSED when probe succeeds after timeout', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError('request timeout'));

    const wrapped = wrapWithResilience(client, FAST_OPTIONS);

    // Trip the circuit to OPEN
    await tripCircuit(wrapped, 5);
    expect(getCircuitState(client)).toBe('OPEN');

    // Advance past resetTimeoutMs (30s) to transition to HALF_OPEN
    await vi.advanceTimersByTimeAsync(30_001);
    expect(getCircuitState(client)).toBe('HALF_OPEN');

    // Now make request succeed for the probe
    originalRequest.mockResolvedValue(200n);

    const probePromise = wrapped.request({ method: 'eth_blockNumber' } as unknown as RpcRequest);
    await vi.runAllTimersAsync();
    const result = await probePromise;

    expect(result).toBe(200n);
    expect(getCircuitState(client)).toBe('CLOSED');
  });

  // 7. HALF_OPEN -> probe fails -> back to OPEN
  it('transitions HALF_OPEN -> OPEN when probe fails', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError('request timeout'));

    const wrapped = wrapWithResilience(client, FAST_OPTIONS);

    // Trip the circuit to OPEN
    await tripCircuit(wrapped, 5);
    expect(getCircuitState(client)).toBe('OPEN');

    // Advance past resetTimeoutMs to transition to HALF_OPEN
    await vi.advanceTimersByTimeAsync(30_001);
    expect(getCircuitState(client)).toBe('HALF_OPEN');

    // Probe call still fails (transient error still set)
    const probePromise = wrapped
      .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
      .catch((err: unknown) => {
        // Only swallow expected transient errors — re-throw unexpected ones
        if (err instanceof Error && /timeout|gateway/i.test(err.message)) return;
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          ((err as Error).name === 'CircuitOpenError' ||
            (err as Error).name === 'RpcCircuitOpenError')
        )
          return;
        throw err;
      });
    await vi.runAllTimersAsync();
    await probePromise;

    expect(getCircuitState(client)).toBe('OPEN');
  });
});

describe('getCircuitState', () => {
  // 8. Returns correct state for wrapped client
  it('returns correct state for a wrapped client', () => {
    const { client } = createMockClient();
    wrapWithResilience(client, FAST_OPTIONS);

    expect(getCircuitState(client)).toBe('CLOSED');
  });

  // 9. Returns "unknown" for unwrapped client
  it('returns "unknown" for an unwrapped client', () => {
    const { client } = createMockClient();

    expect(getCircuitState(client)).toBe('unknown');
  });
});
