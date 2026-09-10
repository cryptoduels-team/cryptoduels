/**
 * Matchmaking idempotency tests — PR7.
 *
 * Verifies that the idempotency gate in RedisMatchmakingQueue.addPlayer
 * correctly prevents duplicate joins while allowing different tiers.
 *
 * Pattern: RED → GREEN.
 */

import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockRedis } from '../testing/mock-redis-store.js';
import { RedisMatchmakingQueue } from './redis-queue.js';

vi.mock('../logger.js', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

describe('RedisMatchmakingQueue — idempotency (PR7)', () => {
  let redis: Redis;
  let queue: RedisMatchmakingQueue;

  beforeEach(async () => {
    redis = createMockRedis() as unknown as Redis;
    queue = new RedisMatchmakingQueue(redis);
    await queue.clear();
  });

  afterEach(() => {
    redis.disconnect();
  });

  describe('addPlayer idempotency gate', () => {
    it('first join succeeds — idempotencyCheck returns 1', async () => {
      const result = await queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.position).toBe(1);
      }
    });

    it('same-tier duplicate join rejected by Lua ZSCORE (player still in queue)', async () => {
      // First join
      const r1 = await queue.addPlayer('0xaaa', 1, 0);
      expect(r1.success).toBe(true);
      if (r1.success) {
        expect(r1.position).toBe(1);
      }

      // Second join same tier — player IS in queue (exists), so idempotency gate
      // is skipped. Lua ZSCORE catches the duplicate → ALREADY_IN_QUEUE.
      const r2 = await queue.addPlayer('0xaaa', 1, 0);
      expect(r2.success).toBe(false);
      if (!r2.success) {
        expect(r2.errorCode).toBe('ALREADY_IN_QUEUE');
      }
    });

    it('duplicate join does NOT create duplicate queue entry', async () => {
      await queue.addPlayer('0xaaa', 1, 0);

      const depth1 = await queue.queueDepth(1, 0);
      expect(depth1).toBe(1);

      // Second join same tier — rejected by Lua ZSCORE
      const r2 = await queue.addPlayer('0xaaa', 1, 0);
      expect(r2.success).toBe(false);

      // Depth should still be 1 (not 2)
      const depth2 = await queue.queueDepth(1, 0);
      expect(depth2).toBe(1);
    });

    it('different tier creates separate idempotency key', async () => {
      const r1 = await queue.addPlayer('0xaaa', 1, 0);
      expect(r1.success).toBe(true);
      if (r1.success) {
        expect(r1.position).toBe(1);
      }

      // Different tier — separate idempotency key, separate queue
      const r2 = await queue.addPlayer('0xaaa', 2, 0);
      expect(r2.success).toBe(true);
      if (r2.success) {
        expect(r2.position).toBe(1); // first position in tier 2
      }
    });

    it('different gameType creates separate idempotency key', async () => {
      const r1 = await queue.addPlayer('0xaaa', 1, 0);
      expect(r1.success).toBe(true);

      // Different game type — separate idempotency bucket
      const r2 = await queue.addPlayer('0xaaa', 1, 1);
      expect(r2.success).toBe(true);
    });

    it('same address can join different tiers independently', async () => {
      // Tier 1
      const r1 = await queue.addPlayer('0xaaa', 1, 0);
      expect(r1.success).toBe(true);

      // Tier 2 — separate idempotency key
      const r2 = await queue.addPlayer('0xaaa', 2, 0);
      expect(r2.success).toBe(true);
      if (r2.success) {
        expect(r2.position).toBe(1);
      }

      // Both tiers should have the player
      expect(await queue.queueDepth(1, 0)).toBe(1);
      expect(await queue.queueDepth(2, 0)).toBe(1);
    });
  });

  describe('idempotency + existing ALREADY_IN_QUEUE', () => {
    it('same-tier duplicate rejects via Lua ZSCORE when player still in queue', async () => {
      // After the first join, the player IS in the queue (EXISTS returns 1).
      // The idempotency gate is SKIPPED because the player is already in queue.
      // The Lua atomicAddPlayer ZSCORE check catches the duplicate → ALREADY_IN_QUEUE.
      await queue.addPlayer('0xaaa', 1, 0);

      // Same player, same tier again — Lua ZSCORE rejects
      const r = await queue.addPlayer('0xaaa', 1, 0);
      expect(r.success).toBe(false);
      if (!r.success) {
        expect(r.errorCode).toBe('ALREADY_IN_QUEUE');
      }
    });
  });
});
