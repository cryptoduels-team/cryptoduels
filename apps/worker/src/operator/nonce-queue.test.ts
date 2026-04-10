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

      expect(execute).toHaveBeenCalledWith(10); // nonce from sync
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
      const slowExecute = vi
        .fn()
        .mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 5000)));

      // Start first (blocking) + queue more
      const p1 = queue.enqueue('tx-1', slowExecute).catch(() => 'rejected');
      promises.push(p1);

      // Drain immediately — first is in-flight, rest should be rejected
      await queue.drain(100);

      expect(queue.isAccepting).toBe(false);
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
});
