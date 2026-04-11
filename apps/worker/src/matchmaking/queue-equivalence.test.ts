/**
 * Queue equivalence tests — verifies that MatchmakingQueue (in-memory) and
 * RedisMatchmakingQueue produce identical results for the same operations.
 *
 * Both implement IMatchmakingQueue. These "contract tests" run the same
 * sequence against both and assert output parity.
 */

import type { Redis } from 'ioredis';
import RedisMock from 'ioredis-mock';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { MatchmakingQueue } from './queue.js';
import { RedisMatchmakingQueue } from './redis-queue.js';

// Stub loggers — both implementations call logger.*
vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// ── Constants ───────────────────────────────────────────────────────────
const ADDR_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;
const ADDR_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as const;
const ADDR_C = '0xcccccccccccccccccccccccccccccccccccccccc' as const;
const TIER = 1;
const GAME_TYPE = 0; // CoinFlip

describe('Queue equivalence: in-memory vs Redis', () => {
  let memQueue: IMatchmakingQueue;
  let redisQueue: IMatchmakingQueue;

  beforeEach(async () => {
    memQueue = new MatchmakingQueue();
    const redis = new RedisMock() as unknown as Redis;
    redisQueue = new RedisMatchmakingQueue(redis);
    await redisQueue.clear();
  });

  // ── E1. addPlayer returns same success result ─────────────────────────
  it('E1 — addPlayer returns success with position=1 for first player in both', async () => {
    const memResult = await memQueue.addPlayer(ADDR_A, TIER, GAME_TYPE);
    const redisResult = await redisQueue.addPlayer(ADDR_A, TIER, GAME_TYPE);

    expect(memResult.success).toBe(true);
    expect(redisResult.success).toBe(true);

    if (memResult.success && redisResult.success) {
      expect(memResult.position).toBe(redisResult.position);
    }
  });

  // ── E2. ALREADY_IN_QUEUE error parity ─────────────────────────────────
  it('E2 — both reject duplicate addPlayer with ALREADY_IN_QUEUE', async () => {
    await memQueue.addPlayer(ADDR_A, TIER, GAME_TYPE);
    await redisQueue.addPlayer(ADDR_A, TIER, GAME_TYPE);

    const memDup = await memQueue.addPlayer(ADDR_A, 2, GAME_TYPE);
    const redisDup = await redisQueue.addPlayer(ADDR_A, 2, GAME_TYPE);

    expect(memDup.success).toBe(false);
    expect(redisDup.success).toBe(false);

    if (!memDup.success && !redisDup.success) {
      expect(memDup.errorCode).toBe(redisDup.errorCode);
      expect(memDup.errorCode).toBe('ALREADY_IN_QUEUE');
    }
  });

  // ── E3. tryMatch produces same player pair (FIFO) ─────────────────────
  it('E3 — tryMatch returns same player1/player2 pair (FIFO order)', async () => {
    // Add same players in same order
    await memQueue.addPlayer(ADDR_A, TIER, GAME_TYPE);
    await memQueue.addPlayer(ADDR_B, TIER, GAME_TYPE);
    await redisQueue.addPlayer(ADDR_A, TIER, GAME_TYPE);
    await redisQueue.addPlayer(ADDR_B, TIER, GAME_TYPE);

    const memMatch = await memQueue.tryMatch(TIER, GAME_TYPE);
    const redisMatch = await redisQueue.tryMatch(TIER, GAME_TYPE);

    expect(memMatch).not.toBeNull();
    expect(redisMatch).not.toBeNull();

    if (memMatch && redisMatch) {
      expect(memMatch.player1).toBe(redisMatch.player1);
      expect(memMatch.player2).toBe(redisMatch.player2);
      expect(memMatch.tierId).toBe(redisMatch.tierId);
      expect(memMatch.gameType).toBe(redisMatch.gameType);
    }
  });

  // ── E4. Full lifecycle parity ─────────────────────────────────────────
  it('E4 — full lifecycle: add 3, match 2, remaining depth=1, clearDuel, rejoin', async () => {
    // Add 3 players to both
    for (const queue of [memQueue, redisQueue]) {
      await queue.addPlayer(ADDR_A, TIER, GAME_TYPE);
      await queue.addPlayer(ADDR_B, TIER, GAME_TYPE);
      await queue.addPlayer(ADDR_C, TIER, GAME_TYPE);
    }

    // Depths match
    const memDepth1 = await memQueue.queueDepth(TIER, GAME_TYPE);
    const redisDepth1 = await redisQueue.queueDepth(TIER, GAME_TYPE);
    expect(memDepth1).toBe(redisDepth1);
    expect(memDepth1).toBe(3);

    // Match in both
    const memMatch = await memQueue.tryMatch(TIER, GAME_TYPE);
    const redisMatch = await redisQueue.tryMatch(TIER, GAME_TYPE);
    expect(memMatch).not.toBeNull();
    expect(redisMatch).not.toBeNull();

    // Remaining depth = 1
    const memDepth2 = await memQueue.queueDepth(TIER, GAME_TYPE);
    const redisDepth2 = await redisQueue.queueDepth(TIER, GAME_TYPE);
    expect(memDepth2).toBe(redisDepth2);
    expect(memDepth2).toBe(1);

    // Both matched players should be in duel
    if (memMatch) {
      const memInDuel = await memQueue.isInDuel(memMatch.player1);
      // biome-ignore lint/style/noNonNullAssertion: test assertion verified by expect
      const redisInDuel = await redisQueue.isInDuel(redisMatch!.player1);
      expect(memInDuel).toBe(true);
      expect(redisInDuel).toBe(true);

      // Clear duel and rejoin
      await memQueue.clearDuel(memMatch.player1);
      // biome-ignore lint/style/noNonNullAssertion: test assertion verified by expect
      await redisQueue.clearDuel(redisMatch!.player1);

      const memRejoin = await memQueue.addPlayer(memMatch.player1, TIER, GAME_TYPE);
      // biome-ignore lint/style/noNonNullAssertion: test assertion verified by expect
      const redisRejoin = await redisQueue.addPlayer(redisMatch!.player1, TIER, GAME_TYPE);

      expect(memRejoin.success).toBe(true);
      expect(redisRejoin.success).toBe(true);
    }
  });
});
