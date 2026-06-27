/**
 * Leaderboard — sorted set backed win counts and earnings.
 *
 * Two sorted sets:
 *   - cryptoduels:leaderboard:wins    — score = win count (integer)
 *   - cryptoduels:leaderboard:earned  — score = USDC base units (Number)
 *
 * Uses ZINCRBY for atomic increments, ZREVRANGE for top-N reads,
 * ZREVRANK for player rank, ZSCORE for player score.
 */

import type { Redis } from 'ioredis';
import RedisMock from 'ioredis-mock';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Leaderboard } from './leaderboard.js';

vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Keys (matches redis-patterns §3 key naming registry)
const WINS_KEY = 'cryptoduels:leaderboard:wins';
const EARNED_KEY = 'cryptoduels:leaderboard:earned';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Leaderboard', () => {
  let redis: Redis;
  let lb: Leaderboard;

  beforeEach(async () => {
    redis = new RedisMock() as unknown as Redis;
    await redis.flushall(); // ioredis-mock shares state across instances
    lb = new Leaderboard(redis);
  });

  afterEach(() => {
    redis.disconnect();
  });

  // -- addWin ---------------------------------------------------------------

  describe('addWin', () => {
    it('increments win count for a new player from 0 to 1', async () => {
      await lb.addWin('0xAlice');
      const score = await redis.zscore(WINS_KEY, '0xAlice');
      expect(score).toBe('1');
    });

    it('increments existing win count from 3 to 4', async () => {
      await redis.zadd(WINS_KEY, 3, '0xAlice');
      await lb.addWin('0xAlice');
      const score = await redis.zscore(WINS_KEY, '0xAlice');
      expect(score).toBe('4');
    });

    it('handles multiple players independently', async () => {
      await lb.addWin('0xAlice');
      await lb.addWin('0xAlice');
      await lb.addWin('0xBob');

      const aliceScore = await redis.zscore(WINS_KEY, '0xAlice');
      const bobScore = await redis.zscore(WINS_KEY, '0xBob');
      expect(aliceScore).toBe('2');
      expect(bobScore).toBe('1');
    });
  });

  // -- addEarnings ----------------------------------------------------------

  describe('addEarnings', () => {
    it('adds USDC earnings for a new player', async () => {
      await lb.addEarnings('0xAlice', 10_000_000); // 10 USDC
      const score = await redis.zscore(EARNED_KEY, '0xAlice');
      expect(score).toBe('10000000');
    });

    it('accumulates earnings across multiple duels', async () => {
      await lb.addEarnings('0xAlice', 10_000_000); // 10 USDC
      await lb.addEarnings('0xAlice', 5_500_000); // 5.5 USDC
      const score = await redis.zscore(EARNED_KEY, '0xAlice');
      expect(score).toBe('15500000'); // 15.5 USDC
    });
  });

  // -- getTopPlayers --------------------------------------------------------

  describe('getTopPlayers', () => {
    it('returns top players by wins in descending order', async () => {
      await lb.addWin('0xAlice'); // 1
      await lb.addWin('0xAlice'); // 2
      await lb.addWin('0xBob'); // 1
      await lb.addWin('0xCarol'); // 3
      await lb.addWin('0xCarol'); // 2... nope
      await lb.addWin('0xCarol'); // 3

      const top = await lb.getTopPlayers('wins', 2);
      expect(top).toHaveLength(2);
      expect(top[0]!.address).toBe('0xCarol');
      expect(top[0]!.score).toBe(3);
      expect(top[1]!.address).toBe('0xAlice');
      expect(top[1]!.score).toBe(2);
    });

    it('returns top players by earnings in descending order', async () => {
      await lb.addEarnings('0xAlice', 20_000_000); // 20 USDC
      await lb.addEarnings('0xBob', 50_000_000); // 50 USDC
      await lb.addEarnings('0xCarol', 30_000_000); // 30 USDC

      const top = await lb.getTopPlayers('earned', 3);
      expect(top).toHaveLength(3);
      expect(top[0]!.address).toBe('0xBob');
      expect(top[0]!.score).toBe(50_000_000);
      expect(top[1]!.address).toBe('0xCarol');
      expect(top[1]!.score).toBe(30_000_000);
      expect(top[2]!.address).toBe('0xAlice');
      expect(top[2]!.score).toBe(20_000_000);
    });

    it('returns empty array when no players', async () => {
      const top = await lb.getTopPlayers('wins', 10);
      expect(top).toEqual([]);
    });

    it('returns fewer than requested when not enough players', async () => {
      await lb.addWin('0xAlice');
      const top = await lb.getTopPlayers('wins', 5);
      expect(top).toHaveLength(1);
    });
  });

  // -- getPlayerRank --------------------------------------------------------

  describe('getPlayerRank', () => {
    it('returns 0 for first place', async () => {
      await lb.addWin('0xCarol'); // 1
      await lb.addWin('0xAlice'); // 1
      await lb.addWin('0xAlice'); // 2

      const rank = await lb.getPlayerRank('0xAlice', 'wins');
      expect(rank).toBe(0); // 2 wins = first place
    });

    it('returns rank 1 for second place', async () => {
      await lb.addWin('0xCarol'); // 1
      await lb.addWin('0xAlice'); // 1
      await lb.addWin('0xAlice'); // 2

      const rank = await lb.getPlayerRank('0xCarol', 'wins');
      expect(rank).toBe(1); // 1 win = second place
    });

    it('returns null for player not in set', async () => {
      const rank = await lb.getPlayerRank('0xUnknown', 'wins');
      expect(rank).toBeNull();
    });
  });

  // -- getPlayerScore -------------------------------------------------------

  describe('getPlayerScore', () => {
    it('returns win count for a player', async () => {
      await redis.zadd(WINS_KEY, 7, '0xAlice');
      const score = await lb.getPlayerScore('0xAlice', 'wins');
      expect(score).toBe(7);
    });

    it('returns earnings for a player', async () => {
      await redis.zadd(EARNED_KEY, 15_000_000, '0xAlice');
      const score = await lb.getPlayerScore('0xAlice', 'earned');
      expect(score).toBe(15_000_000);
    });

    it('returns null for player not in set', async () => {
      const score = await lb.getPlayerScore('0xUnknown', 'wins');
      expect(score).toBeNull();
    });
  });
});
