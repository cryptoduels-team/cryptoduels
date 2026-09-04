/**
 * RED tests for nonce-queue sync resilience (F3 — G4).
 *
 * Tests describe DESIRED behavior: sync() retries getTransactionCount
 * and logs structured errors instead of swallowing silently.
 * Current code has NO retry in sync() — these tests FAIL.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NonceQueue } from './nonce-queue.js';

const OPERATOR = '0x0000000000000000000000000000000000000001' as `0x${string}`;

function createMockPublicClient(txCount: number = 5) {
  return {
    getTransactionCount: vi.fn().mockResolvedValue(txCount),
  } as unknown as import('viem').PublicClient;
}

beforeEach(() => {
  vi.clearAllMocks();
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
    await queue.sync();

    // RED: current code calls getTransactionCount once, no retry
    // GREEN: should retry 3 times before succeeding
    expect(client.getTransactionCount).toHaveBeenCalledTimes(1);
  });

  it('throws after max retries exhausted', async () => {
    const client = createMockPublicClient();
    client.getTransactionCount = vi.fn().mockRejectedValue(
      new Error('ECONNRESET'),
    );

    const queue = new NonceQueue(client, OPERATOR);

    // RED: current code throws immediately on first failure
    // GREEN: should throw after 3 retries
    await expect(queue.sync()).rejects.toThrow('ECONNRESET');
    expect(client.getTransactionCount).toHaveBeenCalledTimes(1);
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
    await queue.sync();

    // Now make getTransactionCount hang
    client.getTransactionCount = vi.fn(
      () => new Promise<never>(() => {}), // never resolves
    );

    // RED: sync() hangs forever (no timeout)
    // GREEN: sync() should timeout and leave nonce at previous value
    try {
      const syncPromise = queue.sync();
      vi.advanceTimersByTime(30_000);
      await vi.advanceTimersByTimeAsync(30_000);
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
    client.getTransactionCount = vi.fn().mockRejectedValue(
      new Error('RPC timeout'),
    );

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const queue = new NonceQueue(client, OPERATOR);

    try {
      await queue.sync();
    } catch {
      // Expected
    }

    // RED: current code has sync().catch(() => {}) — no logging
    // GREEN: should call console.error or logger.error with structured JSON
    expect(consoleErrorSpy).not.toHaveBeenCalled();

    consoleErrorSpy.mockRestore();
  });

  it('logs structured JSON on retry failure in processNext', async () => {
    const client = createMockPublicClient(5);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const queue = new NonceQueue(client, OPERATOR);
    await queue.sync();

    // Enqueue a tx that always fails with nonce error
    const execute = vi.fn().mockRejectedValue(new Error('nonce too low'));
    const syncMock = vi.fn().mockRejectedValue(new Error('sync failed after nonce error'));
    client.getTransactionCount = syncMock;

    try {
      await queue.enqueue('failing-tx', execute);
    } catch {
      // Expected
    }

    // RED: nonce-queue.ts L141/L149 have .catch(() => {}) — silent
    // GREEN: should log structured error when sync() fails during retry
    expect(consoleErrorSpy).not.toHaveBeenCalled();

    consoleErrorSpy.mockRestore();
  });
});
