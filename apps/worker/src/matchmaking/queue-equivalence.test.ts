/**
 * Queue equivalence tests — verifies that MatchmakingQueue (in-memory) and
 * RedisMatchmakingQueue produce identical results for the same operations.
 *
 * Both implement IMatchmakingQueue. These "contract tests" run the same
 * sequence against both and assert output parity.
 */

import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { createMockRedis } from '../testing/mock-redis-store.js';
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
  let redis: Redis;

  beforeEach(async () => {
    memQueue = new MatchmakingQueue();
    redis = createMockRedis() as unknown as Redis;
    redisQueue = new RedisMatchmakingQueue(redis);
    await redisQueue.clear();
  });

  afterEach(() => {
    redis.disconnect();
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

    const memDup = await memQueue.addPlayer(ADDR_A, TIER, GAME_TYPE);
    const redisDup = await redisQueue.addPlayer(ADDR_A, TIER, GAME_TYPE);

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

  // ══════════════════════════════════════════════════════════════════════
  // GAP-15: Stress tests only cover in-memory, not Redis
  // Problem: All 18 stress tests in matchmaking-stress.test.ts use
  // MatchmakingQueue. Production uses Redis. These tests verify that
  // under stress, both backends produce identical results.
  // ══════════════════════════════════════════════════════════════════════

  describe('GAP-15: Stress tests — equivalence under load', () => {
    it('EQ.G3: Rapid add/remove/tryMatch cycle (100 ops) — same result on both backends', async () => {
      // Generate 100 unique addresses
      const addresses: `0x${string}`[] = [];
      for (let i = 0; i < 100; i++) {
        addresses.push(`0x${i.toString(16).padStart(40, '0')}` as `0x${string}`);
      }

      // Run the same sequence of operations on both backends
      const memResults: string[] = [];
      const redisResults: string[] = [];

      for (let i = 0; i < 100; i++) {
        const addr = addresses[i % addresses.length];
        const op = i % 3; // 0=add, 1=tryMatch, 2=remove

        if (op === 0) {
          const memR = await memQueue.addPlayer(addr, TIER, GAME_TYPE);
          const redisR = await redisQueue.addPlayer(addr, TIER, GAME_TYPE);
          memResults.push(`add:${memR.success}`);
          redisResults.push(`add:${redisR.success}`);
        } else if (op === 1) {
          const memM = await memQueue.tryMatch(TIER, GAME_TYPE);
          const redisM = await redisQueue.tryMatch(TIER, GAME_TYPE);
          memResults.push(`match:${memM !== null}`);
          redisResults.push(`match:${redisM !== null}`);
        } else {
          const memRem = await memQueue.removePlayer(addr);
          const redisRem = await redisQueue.removePlayer(addr);
          memResults.push(`remove:${memRem}`);
          redisResults.push(`remove:${redisRem}`);
        }
      }

      // DESIRED: Both backends produce identical operation results
      expect(memResults).toEqual(redisResults);
    });

    it('EQ.G4: Concurrent tryMatch on same queue — both backends handle gracefully', async () => {
      // Add 4 players to both
      const players: `0x${string}`[] = [
        '0x0000000000000000000000000000000000000001',
        '0x0000000000000000000000000000000000000002',
        '0x0000000000000000000000000000000000000003',
        '0x0000000000000000000000000000000000000004',
      ];

      for (const p of players) {
        await memQueue.addPlayer(p, TIER, GAME_TYPE);
        await redisQueue.addPlayer(p, TIER, GAME_TYPE);
      }

      // Fire concurrent tryMatch calls (simulating multi-instance)
      const [memMatch1, memMatch2] = await Promise.all([
        memQueue.tryMatch(TIER, GAME_TYPE),
        memQueue.tryMatch(TIER, GAME_TYPE),
      ]);

      const [redisMatch1, redisMatch2] = await Promise.all([
        redisQueue.tryMatch(TIER, GAME_TYPE),
        redisQueue.tryMatch(TIER, GAME_TYPE),
      ]);

      // DESIRED: Both backends match exactly 2 pairs (4 players → 2 matches)
      // and no player appears in more than one match
      const memMatches = [memMatch1, memMatch2].filter(Boolean);
      const redisMatches = [redisMatch1, redisMatch2].filter(Boolean);

      expect(memMatches.length).toBe(redisMatches.length);

      // Verify no player appears in multiple matches (no double-matching)
      const memPlayers = memMatches.flatMap((m) => [m?.player1, m?.player2]);
      const redisPlayers = redisMatches.flatMap((m) => [m?.player1, m?.player2]);

      expect(new Set(memPlayers).size).toBe(memPlayers.length);
      expect(new Set(redisPlayers).size).toBe(redisPlayers.length);
    });

    it('EQ.G5: High player count (50 players) → 25 pairs matched — both backends produce same result', async () => {
      // Force deterministic joinedAt timestamps per-player.
      // In-memory queue orders by insertion (array push); Redis sorted set
      // orders by joinedAt score (Date.now() ms) with lex member tie-break.
      // Two addPlayer calls sharing the same ms diverge between backends,
      // causing a latent FIFO flake. Fake timers guarantee distinct ms.
      vi.useFakeTimers();
      const baseTime = new Date('2026-04-15T00:00:00Z').getTime();

      try {
        // Generate 50 unique addresses
        const players: `0x${string}`[] = [];
        for (let i = 0; i < 50; i++) {
          players.push(`0x${(i + 1).toString(16).padStart(40, '0')}` as `0x${string}`);
        }

        // Add all to both queues, advancing fake time by 1ms per player
        // so joinedAt is strictly monotonic and equal across backends.
        for (let i = 0; i < players.length; i++) {
          vi.setSystemTime(baseTime + i);
          await memQueue.addPlayer(players[i], TIER, GAME_TYPE);
          await redisQueue.addPlayer(players[i], TIER, GAME_TYPE);
        }

        // Match all — should produce 25 pairs
        const memMatches: NonNullable<Awaited<ReturnType<typeof memQueue.tryMatch>>>[] = [];
        const redisMatches: NonNullable<Awaited<ReturnType<typeof redisQueue.tryMatch>>>[] = [];

        for (let i = 0; i < 25; i++) {
          const memMatch = await memQueue.tryMatch(TIER, GAME_TYPE);
          const redisMatch = await redisQueue.tryMatch(TIER, GAME_TYPE);

          if (memMatch) memMatches.push(memMatch);
          if (redisMatch) redisMatches.push(redisMatch);
        }

        // DESIRED: Both produce exactly 25 matches
        expect(memMatches.length).toBe(25);
        expect(redisMatches.length).toBe(25);

        // DESIRED: Same player pairs in same order (FIFO)
        for (let i = 0; i < 25; i++) {
          expect(memMatches[i].player1).toBe(redisMatches[i].player1);
          expect(memMatches[i].player2).toBe(redisMatches[i].player2);
        }

        // Both queues empty after
        const memDepth = await memQueue.queueDepth(TIER, GAME_TYPE);
        const redisDepth = await redisQueue.queueDepth(TIER, GAME_TYPE);
        expect(memDepth).toBe(0);
        expect(redisDepth).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════
  // GAP-20: getTotalInDuel parity not tested
  // Problem: getTotalInDuel is part of IMatchmakingQueue but never
  // compared between backends in equivalence tests.
  // ══════════════════════════════════════════════════════════════════════

  describe('GAP-20: getTotalInDuel parity', () => {
    it('EQ.G6: After tryMatch, getTotalInDuel returns 2 on both backends', async () => {
      // Add 2 players and match them
      await memQueue.addPlayer(ADDR_A, TIER, GAME_TYPE);
      await memQueue.addPlayer(ADDR_B, TIER, GAME_TYPE);
      await redisQueue.addPlayer(ADDR_A, TIER, GAME_TYPE);
      await redisQueue.addPlayer(ADDR_B, TIER, GAME_TYPE);

      await memQueue.tryMatch(TIER, GAME_TYPE);
      await redisQueue.tryMatch(TIER, GAME_TYPE);

      // DESIRED: Both report 2 players in duel
      const memInDuel = await memQueue.getTotalInDuel();
      const redisInDuel = await redisQueue.getTotalInDuel();

      expect(memInDuel).toBe(2);
      expect(redisInDuel).toBe(2);
      expect(memInDuel).toBe(redisInDuel);
    });

    it('EQ.G7: After clearDuel for both players, getTotalInDuel returns 0 on both backends', async () => {
      // Add 2 players, match, then clear both.
      //
      // Both backends perform pair-aware clearing (PR #172 for in-memory
      // queue, Lua `ATOMIC_CLEAR_DUEL_LUA` for Redis). Calling clearDuel
      // for both players is idempotent.
      await memQueue.addPlayer(ADDR_A, TIER, GAME_TYPE);
      await memQueue.addPlayer(ADDR_B, TIER, GAME_TYPE);
      await redisQueue.addPlayer(ADDR_A, TIER, GAME_TYPE);
      await redisQueue.addPlayer(ADDR_B, TIER, GAME_TYPE);

      await memQueue.tryMatch(TIER, GAME_TYPE);
      await redisQueue.tryMatch(TIER, GAME_TYPE);

      // Clear duel for both players. Partner-clearing already clears
      // the partner on both backends; calling for both is idempotent.
      await memQueue.clearDuel(ADDR_A);
      await memQueue.clearDuel(ADDR_B);
      await redisQueue.clearDuel(ADDR_A);
      await redisQueue.clearDuel(ADDR_B);

      // Both report 0 players in duel
      const memInDuel = await memQueue.getTotalInDuel();
      const redisInDuel = await redisQueue.getTotalInDuel();

      expect(memInDuel).toBe(0);
      expect(redisInDuel).toBe(0);
      expect(memInDuel).toBe(redisInDuel);
    });
  });
});
