/**
 * RED tests for nonce-queue sync resilience (F3 — G4).
 *
 * Tests describe DESIRED behavior: sync() retries getTransactionCount
 * and logs structured errors instead of swallowing silently.
 * Current code has NO retry in sync() — these tests FAIL.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  captureWideEvents,
  type WideEventCapture,
} from '../__tests__/factories/wide-event-capture.js';
import { NonceQueue } from './nonce-queue.js';

const OPERATOR = '0x0000000000000000000000000000000000000001' as `0x${string}`;

let capture: WideEventCapture;

function createMockPublicClient(txCount: number = 5) {
  return {
    getTransactionCount: vi.fn().mockResolvedValue(txCount),
  } as unknown as import('viem').PublicClient;
}

beforeEach(() => {
  capture = captureWideEvents();
  vi.useFakeTimers();
  vi.clearAllMocks();
});

afterEach(() => {
  capture.stop();
  vi.useRealTimers();
});

// ═══════════════════════════════════════════════════════════════════
// D1. sync(): getTransactionCount fails → 3 retries before throw
// ═══════════════════════════════════════════════════════════════════

describe('D1 — sync() getTransactionCount retry', () => {
  it('retries getTransactionCount on transient RPC failure', async () => {
    const client = createMockPublicClient();
    let callCount = 0;
    client.getTransactionCount = vi.fn(async () => {
      callCount++;
      if (callCount <= 3) throw new Error('ECONNRESET');
      return 10;
    });

    const queue = new NonceQueue(client, OPERATOR);
    const syncPromise = queue.sync();
    void syncPromise.catch(() => {}); // drain early — no unhandled rejection under fake timers
    await vi.advanceTimersByTimeAsync(10_000);
    await syncPromise;

    // GREEN: retry logic calls getTransactionCount 4 times (3 failures + 1 success)
    expect(client.getTransactionCount).toHaveBeenCalledTimes(4);
  });

  it('throws after max retries exhausted', async () => {
    const client = createMockPublicClient();
    client.getTransactionCount = vi.fn().mockRejectedValue(new Error('ECONNRESET'));

    const queue = new NonceQueue(client, OPERATOR);

    // GREEN: should throw after 3 retries
    const syncPromise = queue.sync();
    void syncPromise.catch(() => {}); // drain early
    await vi.advanceTimersByTimeAsync(20_000);
    await expect(syncPromise).rejects.toThrow();
    expect(client.getTransactionCount).toHaveBeenCalledTimes(4);
  });
});

// ═══════════════════════════════════════════════════════════════════
// D2. sync(): timeout → typed error, nonce queue state unchanged
// ═══════════════════════════════════════════════════════════════════

describe('D2 — sync() timeout', () => {
  it('sync timeout does not corrupt queue nonce state', async () => {
    const client = createMockPublicClient(10);
    const queue = new NonceQueue(client, OPERATOR);

    // Pre-sync to set initial state
    const preSyncPromise = queue.sync();
    void preSyncPromise.catch(() => {}); // drain early
    await vi.advanceTimersByTimeAsync(10_000);
    await preSyncPromise;

    // Now make getTransactionCount hang
    client.getTransactionCount = vi.fn(
      () => new Promise<never>(() => {}), // never resolves
    );

    // RED: sync() hangs forever (no timeout)
    // GREEN: sync() should timeout and leave nonce at previous value
    const syncPromise = queue.sync();
    void syncPromise.catch(() => {}); // drain early
    await vi.advanceTimersByTimeAsync(20_000);

    try {
      await syncPromise;
    } catch {
      // Expected after timeout
    }

    // Queue should still be usable with previous nonce
    expect(queue.isAccepting).toBe(true);
  });
});

// ═══════════════════════════════════════════════════════════════════
// D3. Structured logging replaces silent .catch(() => {})
// ═══════════════════════════════════════════════════════════════════

describe('D3 — structured logging on sync errors', () => {
  it('logs structured JSON on sync failure instead of swallowing', async () => {
    const client = createMockPublicClient();
    client.getTransactionCount = vi.fn().mockRejectedValue(new Error('RPC timeout'));

    const queue = new NonceQueue(client, OPERATOR);

    const syncPromise = queue.sync();
    void syncPromise.catch(() => {}); // drain early
    await vi.advanceTimersByTimeAsync(10_000);

    try {
      await syncPromise;
    } catch {
      // Expected
    }

    // GREEN: the sync failure must be visible as a structured wide event
    expect(capture.fields('error', 'nonce:sync_retry_failed')).toEqual([
      expect.objectContaining({ operator: OPERATOR, error: expect.any(String) }),
    ]);

    vi.clearAllMocks();
  });

  it('logs structured JSON on retry failure in processNext', async () => {
    const client = createMockPublicClient(5);

    const queue = new NonceQueue(client, OPERATOR);
    const preSyncPromise = queue.sync();
    await vi.advanceTimersByTimeAsync(10_000);
    await preSyncPromise;

    // Enqueue a tx that always fails with nonce error
    const execute = vi.fn().mockRejectedValue(new Error('nonce too low'));
    const syncMock = vi.fn().mockRejectedValue(new Error('sync failed after nonce error'));
    client.getTransactionCount = syncMock;

    const enqueuePromise = queue.enqueue('failing-tx', execute);
    void enqueuePromise.catch(() => {}); // drain early
    await vi.advanceTimersByTimeAsync(30_000);
    await vi.runAllTimersAsync();

    try {
      await enqueuePromise;
    } catch {
      // Expected
    }

    // GREEN: the retry failure must be visible as a structured wide event for
    // the transaction that was retried (sync() also logs one without an id).
    expect(capture.fields('error', 'nonce:sync_retry_failed')).toContainEqual(
      expect.objectContaining({ id: 'failing-tx', error: expect.any(String) }),
    );

    vi.clearAllMocks();
  });
});
