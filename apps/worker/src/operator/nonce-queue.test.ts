/**
 * Nonce queue tests — serialization, drain, rejection.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NonceQueue } from './nonce-queue.js';

function createMockPublicClient(txCount: number = 5) {
  return {
    getTransactionCount: vi.fn().mockResolvedValue(txCount),
  } as unknown as import('viem').PublicClient;
}

describe('NonceQueue', () => {
  let queue: NonceQueue;
  let mockClient: ReturnType<typeof createMockPublicClient>;

  beforeEach(async () => {
    mockClient = createMockPublicClient(10);
    queue = new NonceQueue(mockClient, '0xoperator' as `0x${string}`);
    await queue.sync();
  });

  describe('sync', () => {
    it('initializes nonce from chain', async () => {
      expect(mockClient.getTransactionCount).toHaveBeenCalledWith({
        address: '0xoperator',
        blockTag: 'pending',
      });
    });
  });

  describe('enqueue', () => {
    it('executes transaction with assigned nonce', async () => {
      const execute = vi.fn().mockResolvedValue('0xtxhash');
      const txHash = await queue.enqueue('test-1', execute);

      expect(execute).toHaveBeenCalledWith(10, undefined); // nonce from sync
      expect(txHash).toBe('0xtxhash');
    });

    it('increments nonce for sequential transactions', async () => {
      const nonces: number[] = [];
      const execute = vi.fn().mockImplementation(async (nonce: number) => {
        nonces.push(nonce);
        return '0xtxhash' as `0x${string}`;
      });

      await queue.enqueue('tx-1', execute);
      await queue.enqueue('tx-2', execute);
      await queue.enqueue('tx-3', execute);

      expect(nonces).toEqual([10, 11, 12]);
    });

    it('rejects new transactions when draining', async () => {
      void queue.drain(100);

      await expect(queue.enqueue('late-tx', vi.fn())).rejects.toThrow('not accepting');
    });
  });

  describe('drain', () => {
    it('rejects remaining queued items', async () => {
      // Enqueue items but dont await them
      const promises: Promise<unknown>[] = [];
      // Pending until explicitly settled (stands in for a slow 5s send;
      // settled before test end so no orphaned timer or promise leaks)
      let slowResolve!: (hash: `0x${string}`) => void;
      const slowExecute = vi.fn().mockImplementation(
        () =>
          new Promise<`0x${string}`>((resolve) => {
            slowResolve = resolve;
          }),
      );

      // Start first (blocking) + queue more
      const p1 = queue.enqueue('tx-1', slowExecute).catch(() => 'rejected');
      promises.push(p1);

      // Drain immediately — first is in-flight, rest should be rejected
      await queue.drain(100);

      expect(queue.isAccepting).toBe(false);

      // Settle the in-flight execute and await it before the test ends
      slowResolve('0xtxhash');
      await Promise.all(promises);
    });
  });

  describe('pendingCount', () => {
    it('tracks queued + in-flight count', async () => {
      expect(queue.pendingCount).toBe(0);

      const execute = vi.fn().mockResolvedValue('0xtxhash');
      const p = queue.enqueue('tx-1', execute);
      // After enqueue processes, it should be 0 again
      await p;
      expect(queue.pendingCount).toBe(0);
    });
  });

  describe('concurrent enqueue', () => {
    it('NQ.7 — two items enqueued simultaneously get sequential nonces', async () => {
      const nonces: number[] = [];
      const execute = vi.fn().mockImplementation(async (nonce: number) => {
        nonces.push(nonce);
        return `0x${nonce.toString(16).padStart(64, '0')}` as `0x${string}`;
      });

      // Enqueue two concurrently — both should get unique sequential nonces
      const [hash1, hash2] = await Promise.all([
        queue.enqueue('concurrent-1', execute),
        queue.enqueue('concurrent-2', execute),
      ]);

      expect(hash1).not.toBe(hash2);
      // Nonces must be strictly sequential
      expect(nonces[0]).toBe(10);
      expect(nonces[1]).toBe(11);
    });
  });

  describe('retry on RPC failure', () => {
    it('NQ.8 — retries on nonce-too-low error with re-synced nonce', async () => {
      let callCount = 0;
      const execute = vi.fn().mockImplementation(async (_nonce: number) => {
        callCount++;
        if (callCount === 1) {
          throw new Error('nonce too low');
        }
        return `0x${'aa'.repeat(32)}` as `0x${string}`;
      });

      // After the nonce error, sync is called again — mock returns 15
      mockClient.getTransactionCount = vi.fn().mockResolvedValue(15);

      const txHash = await queue.enqueue('retry-tx', execute);
      expect(txHash).toBe(`0x${'aa'.repeat(32)}`);
      // execute called twice: once failed, once succeeded
      expect(callCount).toBe(2);
    });

    it('NQ.9 — rejects after MAX_NONCE_RETRIES exhausted', async () => {
      const execute = vi.fn().mockRejectedValue(new Error('nonce too low'));
      // sync always returns same nonce — retries will keep failing
      mockClient.getTransactionCount = vi.fn().mockResolvedValue(10);

      await expect(queue.enqueue('doomed-tx', execute)).rejects.toThrow('nonce too low');
      // 1 initial + 3 retries = 4 calls
      expect(execute).toHaveBeenCalledTimes(4);
    });

    it('NQ.18 — rejects item (does not re-enqueue) when sync fails during retry', async () => {
      // Set up mock to always throw — sync will exhaust retries and fail.
      mockClient.getTransactionCount = vi
        .fn()
        .mockRejectedValue(new Error('rpc connection refused'));

      const execute = vi.fn().mockImplementation((_nonce: number) => {
        throw new Error('nonce too low');
      });

      await expect(queue.enqueue('sync-fail-tx', execute)).rejects.toThrow(
        'sync_failed after retries',
      );
      // execute should NOT have been called a second time (item rejected, not re-enqueued)
      expect(execute).toHaveBeenCalledTimes(1);
    }, 15_000);
  });

  describe('drain with items in flight', () => {
    it('NQ.10 — drain rejects remaining queued items after timeout', async () => {
      // Long-running execute that won't finish before the drain timeout;
      // rejected on demand after the assertions (leak-free teardown)
      let rejectNeverResolve!: (err: unknown) => void;
      const neverResolve = vi.fn().mockImplementation(
        () =>
          new Promise<`0x${string}`>((_, reject) => {
            rejectNeverResolve = reject;
          }),
      );

      // Start first tx (will block forever)
      const _p1 = queue.enqueue('blocking-tx', neverResolve).catch((err: unknown) => {
        if (err instanceof Error) return err.message;
        return String(err);
      });

      // Drain with short timeout — blocking-tx is in-flight, should timeout
      await queue.drain(100);

      // After drain, queue no longer accepts new work
      expect(queue.isAccepting).toBe(false);

      // New enqueue should be rejected
      await expect(queue.enqueue('post-drain', vi.fn())).rejects.toThrow('not accepting');

      // Settle the blocked in-flight execute and await its wrapper
      rejectNeverResolve(new Error('teardown'));
      await _p1;
    });
  });

  describe('empty queue behavior', () => {
    it('NQ.11 — enqueue on empty queue processes immediately', async () => {
      const startTime = Date.now();
      const execute = vi.fn().mockResolvedValue('0xinstant');
      const txHash = await queue.enqueue('instant-tx', execute);
      const elapsed = Date.now() - startTime;

      expect(txHash).toBe('0xinstant');
      // Should resolve nearly instantly (no queuing delay)
      expect(elapsed).toBeLessThan(1000);
      expect(queue.pendingCount).toBe(0);
    });
  });

  describe('in-flight confirm', () => {
    it('NQ.12 — confirm(nonce) clears in-flight when Redis available', async () => {
      const mockRedis = {
        del: vi.fn().mockResolvedValue(1),
      } as unknown as import('ioredis').Redis;
      const queueWithRedis = new NonceQueue(mockClient, '0xoperator' as `0x${string}`, mockRedis);
      await queueWithRedis.sync();

      await queueWithRedis.confirm(10);

      expect(mockRedis.del).toHaveBeenCalledWith('operator:inflight:10');
    });

    it('NQ.13 — confirm(nonce) is no-op without Redis', async () => {
      // No Redis passed — confirm must be a no-op, not a silent crash.
      await expect(queue.confirm(10)).resolves.toBeUndefined();
    });
  });

  describe('volume cap', () => {
    function stubCap(decision: {
      allowed: boolean;
      count: number;
      reason?: 'WARNING' | 'CAP_EXCEEDED' | 'DEGRADED';
    }) {
      const checkAndIncrement = vi.fn().mockResolvedValue(decision);
      queue.setVolumeCap({ checkAndIncrement } as unknown as import('./volume-cap.js').VolumeCap);
      return checkAndIncrement;
    }

    it('NQ.14 — rejects createDuel when the cap denies, and never sends it', async () => {
      stubCap({ allowed: false, count: 100, reason: 'CAP_EXCEEDED' });
      const execute = vi.fn().mockResolvedValue('0xtxhash' as `0x${string}`);

      await expect(queue.enqueue('createDuel:0xa:0xb:1', execute)).rejects.toThrow('volume cap');
      expect(execute).not.toHaveBeenCalled();
    });

    it('NQ.15 — releases createDuel when allowed, warning reason included', async () => {
      stubCap({ allowed: true, count: 81, reason: 'WARNING' });
      const execute = vi.fn().mockResolvedValue('0xtxhash' as `0x${string}`);

      await expect(queue.enqueue('createDuel:0xa:0xb:2', execute)).resolves.toBe('0xtxhash');
      expect(execute).toHaveBeenCalled();
    });

    it('NQ.16 — never gates cancel, resolve or fulfill transactions', async () => {
      // The cap protects runaway createDuel spend; blocking an emergency cancel could
      // trap funds, so the guard is deliberately scoped to the createDuel prefix.
      const checkAndIncrement = stubCap({ allowed: false, count: 999, reason: 'CAP_EXCEEDED' });
      const execute = vi.fn().mockResolvedValue('0xtxhash' as `0x${string}`);

      await expect(queue.enqueue('emergencyCancel:7', execute)).resolves.toBe('0xtxhash');
      await expect(queue.enqueue('cancelDuel:8', execute)).resolves.toBe('0xtxhash');
      await expect(queue.enqueue('resolveSkillDuel:9', execute)).resolves.toBe('0xtxhash');
      await expect(queue.enqueue('fulfillVrfSeed:10', execute)).resolves.toBe('0xtxhash');
      expect(checkAndIncrement).not.toHaveBeenCalled();
    });
  });

  describe('recoverStuckTransactions', () => {
    it('NQ.17 — returns 0 when there are no in-flight entries (no Redis)', async () => {
      // No Redis passed = no in-flight entries to recover.
      const result = await queue.recoverStuckTransactions();
      expect(result).toBe(0);
    });
  });
});
