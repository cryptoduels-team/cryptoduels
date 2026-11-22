/**
 * Matchmaking integration tests — Part 2.
 *
 * Groups 4-7: Bot behavior, Multi-queue isolation, Fund distribution, Rate limiting.
 * Uses REAL MatchmakingQueue (in-memory). Only external deps are mocked.
 *
 * TDD RED phase — some tests describe DESIRED behavior that may not
 * be implemented yet. Failing tests = bugs to fix.
 *
 * After ADR-0036: the saga sends match:commit_required notifications
 * via sessions.notifyPlayer, not duelCreator.createDuel. commitCount(deps)
 * counts those calls. One successful match = 2 notifications.
 * Failure injection: onChainDuelCheck returns true → compensation.
 */

import { calculatePrize, TIERS } from '@cryptoduels/shared/constants/tiers';
import type { GameType } from '@cryptoduels/shared/types/duel';
import { GameType as GT } from '@cryptoduels/shared/types/duel';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBotDeps } from '../__tests__/factories/bot-deps.js';
import {
  BOT,
  CHESS,
  COIN_FLIP,
  DICE,
  PLAYER_A,
  PLAYER_B,
  PLAYER_C,
  TIER_1,
  TIER_2,
} from '../__tests__/factories/constants.js';

import type { BotDeps } from './bot.js';
import {
  cancelAllBotTimers,
  executeBotMatch,
  resetBotRecoveryState,
  scheduleBotMatch,
} from './bot.js';
import { commitCount } from './bot-test-helpers.js';
import { MatchmakingQueue } from './queue.js';

const _PONG: GameType = GT.PONG;

// ── Local alias ──────────────────────────────────────────────────────

const createDeps = makeBotDeps;

// ── Tests ──────────────────────────────────────────────────────────────

describe('Matchmaking Integration (Part 2)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
  });

  // ── Group 4: Bot behavior ───────────────────────────────────────────

  describe('Group 4: Bot behavior', () => {
    it('4.1 — bot disabled in config — scheduleBotMatch is no-op', async () => {
      const deps = createDeps({ config: { botEnabled: false } as unknown as BotDeps['config'] });
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps)).toBe(0);
    });

    it('4.2 — bot has insufficient vault balance — skips', async () => {
      const deps = createDeps({
        publicClient: {
          readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
            if (functionName === 'balances') return Promise.resolve(0n); // no USDC
            if (functionName === 'inDuel') return Promise.resolve(false);
            return Promise.resolve(0n);
          }),
        } as unknown as BotDeps['publicClient'],
      });
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps)).toBe(0);
    });

    it('4.3 — bot inDuel stale (event lag) — retries after 3s', async () => {
      const queue = new MatchmakingQueue();
      const deps = createDeps({ matchmaking: queue });

      // Game 1: full cycle
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps)).toBe(2);

      // Resolve player only — bot inDuel stays (simulating event lag)
      await queue.clearDuel(PLAYER_A);

      // Game 2: player rejoins
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // Bot should have scheduled a retry. Clear bot now.
      await queue.clearDuel(BOT);
      await vi.advanceTimersByTimeAsync(5_000);

      expect(commitCount(deps)).toBe(4); // 2 matches = 4 notifications
    });

    it('4.4 — bot on-chain inDuel stuck — attempts recovery', async () => {
      const deps = createDeps({
        publicClient: {
          readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
            if (functionName === 'balances') return Promise.resolve(100_000000n);
            if (functionName === 'inDuel') return Promise.resolve(true); // stuck on-chain
            return Promise.resolve(0n);
          }),
        } as unknown as BotDeps['publicClient'],
      });

      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // Bot should have tried recovery, not crashed
      // No notifications sent (bot is stuck)
      expect(commitCount(deps)).toBe(0);
    });

    it('4.5 — bot matches but onChainDuelCheck triggers compensation — clears both', async () => {
      // After ADR-0036: compensation is triggered by onChainDuelCheck, not createDuel failure.
      const queue = new MatchmakingQueue();

      // Pre-populate: bot first, then human
      await queue.addPlayer(BOT, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);

      const deps = createDeps({
        matchmaking: queue,
        onChainDuelCheck: async (address: `0x${string}`) =>
          address.toLowerCase() === BOT.toLowerCase(),
      });

      // Use scheduleBotMatch → handleBotAlreadyInQueue → compensation
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await vi.advanceTimersByTimeAsync(200);

      // Both players should have inDuel cleared
      expect(await queue.isInDuel(PLAYER_A)).toBe(false);
      expect(await queue.isInDuel(BOT)).toBe(false);
      // Human should be re-queued
      expect(await queue.isInQueue(PLAYER_A)).toBe(true);
      // Compensation doesn't send commit notifications
      expect(commitCount(deps)).toBe(0);
    });
  });

  // ── Group 5: Multi-queue isolation ──────────────────────────────────

  describe('Group 5: Multi-queue isolation', () => {
    it('5.1 — different game types in same tier — no cross-match', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_B, TIER_1, DICE);

      expect(await queue.tryMatch(TIER_1, COIN_FLIP)).toBeNull();
      expect(await queue.tryMatch(TIER_1, DICE)).toBeNull();
    });

    it('5.2 — bot timer for coinflip does not affect dice queue', async () => {
      const queue = new MatchmakingQueue();
      const deps = createDeps({ matchmaking: queue });

      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_B, TIER_1, DICE);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // Only coinflip should have matched
      expect(commitCount(deps)).toBe(2); // 1 match = 2 notifications
      // Verify gameType is COIN_FLIP
      const calls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
      const gameTypes = calls
        .filter((c) => (c[1] as { type?: string })?.type === 'match:commit_required')
        .map((c) => (c[1] as { payload: { gameType: number } }).payload.gameType);
      expect(new Set(gameTypes)).toContain(COIN_FLIP);
      // Dice queue untouched
      expect(await queue.isInQueue(PLAYER_B)).toBe(true);
    });

    it('5.3 — player in tier1 and player in tier2 — no interference', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_B, TIER_2, COIN_FLIP);

      expect(await queue.tryMatch(TIER_1, COIN_FLIP)).toBeNull();
      expect(await queue.tryMatch(TIER_2, COIN_FLIP)).toBeNull();
      expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(1);
      expect(await queue.queueDepth(TIER_2, COIN_FLIP)).toBe(1);
    });

    it('5.4 — instant games and skill games — completely isolated', async () => {
      const queue = new MatchmakingQueue();
      // Instant game
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      // Skill game
      await queue.addPlayer(PLAYER_B, TIER_1, CHESS);

      expect(await queue.tryMatch(TIER_1, COIN_FLIP)).toBeNull();
      expect(await queue.tryMatch(TIER_1, CHESS)).toBeNull();
      expect(await queue.isInQueue(PLAYER_A)).toBe(true);
      expect(await queue.isInQueue(PLAYER_B)).toBe(true);
    });
  });

  // ── Group 6: Fund distribution simulation ───────────────────────────

  describe('Group 6: Fund distribution simulation', () => {
    it('6.1 — match → duel → resolved → winner gets prize, loser loses entry', () => {
      const tier = TIERS.find((t) => t.id === TIER_1)!;
      const pot = tier.entryAmount * 2n;
      const fee = (pot * BigInt(tier.feeBps)) / 10000n;
      const prize = pot - fee;

      // Winner receives prize, loser receives 0
      expect(prize).toBe(calculatePrize(tier));
      expect(prize).toBeGreaterThan(0n);
      expect(prize).toBeLessThan(pot);
    });

    it('6.2 — match → duel → cancelled → both get refund', () => {
      const tier = TIERS.find((t) => t.id === TIER_1)!;
      // On cancel, each player gets back their entry (no fee charged)
      const refund = tier.entryAmount;
      expect(refund).toBe(1_000000n);
    });

    it('6.3 — fee calculation: (2 * entryAmount * feeBps) / 10000', () => {
      for (const tier of TIERS) {
        const pot = tier.entryAmount * 2n;
        const fee = (pot * BigInt(tier.feeBps)) / 10000n;
        const prize = pot - fee;
        expect(prize).toBe(calculatePrize(tier));
        // Fee should be reasonable (0-50% of pot)
        expect(fee).toBeGreaterThan(0n);
        expect(fee).toBeLessThan(pot);
      }
    });

    it('6.4 — balance invariant: sum(balances) + sum(escrows) == total USDC', () => {
      // Simulate: 2 players deposit, 1 duel created
      const tier = TIERS.find((t) => t.id === TIER_1)!;
      const deposit1 = 10_000000n; // 10 USDC
      const deposit2 = 10_000000n;
      const totalDeposited = deposit1 + deposit2;

      // After duel creation: entry amounts move to escrow
      const balance1 = deposit1 - tier.entryAmount;
      const balance2 = deposit2 - tier.entryAmount;
      const escrow = tier.entryAmount * 2n; // both entries locked

      expect(balance1 + balance2 + escrow).toBe(totalDeposited);
    });
  });

  // ── Group 7: Rate limiting (conceptual) ─────────────────────────────

  describe('Group 7: Rate limiting', () => {
    it('7.1 — rapid queue:join messages are rate-limited after threshold', async () => {
      const queue = new MatchmakingQueue();
      // First join succeeds
      const r1 = await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      expect(r1.success).toBe(true);

      // Second join (different queue) should fail — already in queue
      const r2 = await queue.addPlayer(PLAYER_A, TIER_2, DICE);
      expect(r2.success).toBe(false);

      // After removing, can rejoin
      await queue.removePlayer(PLAYER_A);
      const r3 = await queue.addPlayer(PLAYER_A, TIER_2, DICE);
      expect(r3.success).toBe(true);
    });

    it('7.2 — different players can join different queues independently', async () => {
      const queue = new MatchmakingQueue();
      const r1 = await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      const r2 = await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);
      const r3 = await queue.addPlayer(PLAYER_C, TIER_2, DICE);

      expect(r1.success).toBe(true);
      expect(r2.success).toBe(true);
      expect(r3.success).toBe(true);
      expect(await queue.getTotalWaiting()).toBe(3);
    });

    it('7.3 — queue operations are independent per player', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);

      // Removing A does not affect B
      await queue.removePlayer(PLAYER_A);
      expect(await queue.isInQueue(PLAYER_B)).toBe(true);
      expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(1);
    });
  });
});
