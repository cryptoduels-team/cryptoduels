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

  describe('getPlayerQueueInfo', () => {
    it('RQ.1: returns correct tier/gameType for queued player', async () => {
      await queue.addPlayer('0xaaa', 3, 1);

      const info = await queue.getPlayerQueueInfo('0xaaa');
      expect(info).not.toBeNull();
      expect(info!.tierId).toBe(3);
      expect(info!.gameType).toBe(1);
    });

    it('RQ.2: returns null for player not in queue', async () => {
      const info = await queue.getPlayerQueueInfo('0xnonexistent');
      expect(info).toBeNull();
    });

    it('RQ.3: returns null after player is removed', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.removePlayer('0xaaa');

      const info = await queue.getPlayerQueueInfo('0xaaa');
      expect(info).toBeNull();
    });
  });

  describe('grace period asymmetry (Redis vs in-memory)', () => {
    /**
     * DESIGN GAP: RedisMatchmakingQueue.removePlayer does NOT accept a
     * `disconnect` flag and has NO grace period implementation.
     * The in-memory MatchmakingQueue.removePlayer(address, disconnect=false)
     * supports a 15s grace period where disconnected players hold their
     * queue position and can reconnect.
     *
     * These tests document the asymmetry so it can be addressed later.
     */

    it('RQ.4: removePlayer with disconnect=true logs warn and removes immediately — no grace period', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);

      const { logger: mockLogger } = await import('../logger.js');

      // Redis version accepts disconnect flag but logs a warning — grace period not yet implemented.
      await queue.removePlayer('0xaaa', true);

      expect(mockLogger.warn).toHaveBeenCalledWith(
        'mm:redis_grace_period_not_implemented',
        { address: '0xaaa' },
      );
      expect(await queue.isInQueue('0xaaa')).toBe(false);
      expect(await queue.queueDepth(1, 0)).toBe(1);
    });

    it('RQ.5: after removePlayer, player cannot reconnect to same queue position', async () => {
      await queue.addPlayer('0xaaa', 1, 0);
      await queue.addPlayer('0xbbb', 1, 0);
      await queue.addPlayer('0xccc', 1, 0);

      // Remove middle-ish player (0xaaa was position 1)
      await queue.removePlayer('0xaaa');

      // Force a later timestamp so the re-added player is definitively last
      vi.spyOn(Date, 'now').mockReturnValueOnce(Date.now() + 1000);

      // Re-add — in-memory queue with grace period would restore to position 1.
      // Redis version: player goes to the back of the queue.
      const result = await queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(true);
      if (result.success) {
        // Player gets last position, not their original position
        expect(result.position).toBe(3); // 0xbbb=1, 0xccc=2, 0xaaa=3
      }
    });
  });

  describe('error handling', () => {
    it('RQ.6: pipeline exec returns error tuple — returns false and logs error', async () => {
      await queue.addPlayer('0xaaa', 1, 0);

      // Spy on pipeline to simulate an error in one of the pipeline results
      const origPipeline = redis.pipeline.bind(redis);
      vi.spyOn(redis, 'pipeline').mockImplementationOnce(() => {
        const pipe = origPipeline();
        pipe.exec = async () => {
          // Return error tuples — [Error, null] for each command
          return [
            [new Error('READONLY'), null],
            [new Error('READONLY'), null],
          ] as [Error | null, unknown][];
        };
        return pipe;
      });

      const { logger: mockLogger } = await import('../logger.js');

      // removePlayer uses a pipeline internally — pipeline errors cause false return
      const removed = await queue.removePlayer('0xaaa');
      expect(removed).toBe(false);
      expect(mockLogger.error).toHaveBeenCalledWith(
        'mm:remove_player_pipeline_error',
        expect.objectContaining({ address: '0xaaa' }),
      );
    });

    it('RQ.7: Lua eval throws — error propagated', async () => {
      // Mock eval to throw (simulates Redis connection error during Lua execution)
      vi.spyOn(redis, 'eval').mockRejectedValueOnce(new Error('NOSCRIPT'));

      await expect(queue.addPlayer('0xaaa', 1, 0)).rejects.toThrow('NOSCRIPT');
    });

    it('RQ.8: getTotalWaiting with no keys — returns 0', async () => {
      // Fresh queue with no players at all
      const total = await queue.getTotalWaiting();
      expect(total).toBe(0);
    });
  });
});
