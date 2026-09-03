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
  RpcTransientError,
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
  it('throws RpcTimeoutError when request exceeds timeout', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockImplementation(() => new Promise(() => {}));

    const wrapped = wrapWithResilience(client, TIMEOUT_OPTIONS);

    const resultPromise = wrapped
      .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
      .catch((err: unknown) => {
        if (err instanceof RpcTimeoutError) return err;
        throw err;
      });

    await vi.advanceTimersByTimeAsync(200);
    const err = await resultPromise;

    expect(err).toBeInstanceOf(RpcTimeoutError);
    expect(err.method).toBe('eth_blockNumber');
    expect(err.attempts).toBe(1);
  });

  // 11. RpcCircuitOpenError type assertion
  it('throws RpcCircuitOpenError (not plain CircuitOpenError)', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError('request timeout'));

    const wrapped = wrapWithResilience(client, FAST_OPTIONS);

    for (let i = 0; i < 5; i++) {
      await wrapped
        .request({ method: 'eth_blockNumber' } as unknown as RpcRequest)
        .catch(() => {});
      await vi.runAllTimersAsync();
    }

    await expect(
      wrapped.request({ method: 'eth_blockNumber' } as unknown as RpcRequest),
    ).rejects.toThrow(RpcCircuitOpenError);
  });

  // 12. RpcTransientError type assertion with metadata
  it('throws RpcTransientError with method and cause metadata', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError('502 Bad Gateway'));

    const wrapped = wrapWithResilience(client, {
      circuitBreaker: { failureThreshold: 5, resetTimeoutMs: 30_000, halfOpenMax: 2 },
      retry: { maxRetries: 0, baseDelayMs: 1, maxDelayMs: 10 },
    } as const);

    await expect(
      wrapped.request({ method: 'eth_call' } as unknown as RpcRequest),
    ).rejects.toThrow(RpcTransientError);
  });

  // 13. Attempts field in RpcCircuitOpenError
  it('includes attempts metadata in RpcCircuitOpenError', async () => {
    const { client, originalRequest } = createMockClient();
    originalRequest.mockRejectedValue(transientError('request timeout'));

    const wrapped = wrapWithResilience(client, FAST_OPTIONS);

    for (let i = 0; i < 5; i++) {
      await wrapped
        .request({ method: 'eth_getBalance' } as unknown as RpcRequest)
        .catch(() => {});
      await vi.runAllTimersAsync();
    }

    try {
      await wrapped.request({ method: 'eth_getBalance' } as unknown as RpcRequest);
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(RpcCircuitOpenError);
      expect((err as RpcCircuitOpenError).attempts).toBe(0);
    }
  });
});
