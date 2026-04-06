/**
 * RedisMatchmakingQueue tests — mirrors queue.test.ts but backed by ioredis-mock.
 *
 * Uses real Lua scripts (ATOMIC_ADD_PLAYER_LUA + atomic-pair.lua) via ioredis-mock eval.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import RedisMock from 'ioredis-mock';
import type { Redis } from 'ioredis';
import { RedisMatchmakingQueue } from './redis-queue.js';

// Stub the logger to silence output during tests
vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

describe('RedisMatchmakingQueue', () => {
  let redis: Redis;
  let queue: RedisMatchmakingQueue;

  beforeEach(async () => {
    redis = new RedisMock() as unknown as Redis;
    queue = new RedisMatchmakingQueue(redis);
    await queue.clear();
  });

  describe('addPlayer', () => {
    it('adds a player to the queue and returns position', async () => {
      const result = await queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.position).toBe(1);
      }
    });

    it('rejects player already in queue', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      const result = await queue.addPlayer('0xaaa', 2, 0);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errorCode).toBe('ALREADY_IN_QUEUE');
      }
    });

    it('rejects player in active duel', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.tryMatch(1, 0);

      const result = await queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errorCode).toBe('ALREADY_IN_DUEL');
      }
    });

    it('tracks total waiting count', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 2, 0);
      expect(await queue.getTotalWaiting()).toBe(2);
    });
  });

  describe('removePlayer', () => {
    it('removes a player from the queue', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      expect(await queue.removePlayer('0xaaa')).toBe(true);
      expect(await queue.isInQueue('0xaaa')).toBe(false);
    });

    it('returns false for player not in queue', async () => {
      expect(await queue.removePlayer('0xnonexistent')).toBe(false);
    });
  });

  describe('tryMatch', () => {
    it('matches first two players in same tier (FIFO)', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.addPlayer('0xccc', 1, 0);

      const match = await queue.tryMatch(1, 0);
      expect(match).not.toBeNull();
      expect(match!.player1).toBe('0xaaa');
      expect(match!.player2).toBe('0xbbb');
    });

    it('returns null when fewer than 2 players', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      expect(await queue.tryMatch(1, 0)).toBeNull();
    });

    it('marks matched players as in duel', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.tryMatch(1, 0);

      expect(await queue.isInDuel('0xaaa')).toBe(true);
      expect(await queue.isInDuel('0xbbb')).toBe(true);
    });

    it('does not cross-match different tiers', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 2, 0);
      expect(await queue.tryMatch(1, 0)).toBeNull();
      expect(await queue.tryMatch(2, 0)).toBeNull();
    });

    it('does not cross-match different game types', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 1);
      expect(await queue.tryMatch(1, 0)).toBeNull();
      expect(await queue.tryMatch(1, 1)).toBeNull();
    });
  });

  describe('clearDuel', () => {
    it('allows player to rejoin queue after duel clears', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.tryMatch(1, 0);

      await queue.clearDuel('0xaaa');
      const result = await queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(true);
    });
  });

  describe('queueDepth', () => {
    it('returns correct depth per tier+gameType', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.addPlayer('0xccc', 2, 0);

      expect(await queue.queueDepth(1, 0)).toBe(2);
      expect(await queue.queueDepth(2, 0)).toBe(1);
      expect(await queue.queueDepth(3, 0)).toBe(0);
    });
  });

  describe('clear', () => {
    it('removes all players from all queues', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 2, 1);
      await queue.clear();

      expect(await queue.getTotalWaiting()).toBe(0);
      expect(await queue.getTotalInDuel()).toBe(0);
    });
  });
});
