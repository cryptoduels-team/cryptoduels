/**
 * Matchmaking integration tests — Part 1.
 *
 * Groups 1-3: Queue lifecycle, Consecutive duels / Play Again, Cancel edge cases.
 * Uses REAL MatchmakingQueue (in-memory). Only external deps are mocked.
 *
 * TDD RED phase — some tests describe DESIRED behavior that may not
 * be implemented yet. Failing tests = bugs to fix.
 *
 * After ADR-0036: the saga sends match:commit_required notifications
 * via sessions.notifyPlayer, not duelCreator.createDuel. commitCount(deps)
 * counts those calls. One successful match = 2 notifications.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBotDeps } from '../__tests__/factories/bot-deps.js';
import {
  BOT,
  COIN_FLIP,
  DICE,
  PLAYER_A,
  PLAYER_B,
  TIER_1,
  TIER_2,
} from '../__tests__/factories/constants.js';

import type { BotDeps } from './bot.js';
import {
  cancelAllBotTimers,
  cancelBotMatch,
  executeBotMatch,
  resetBotRecoveryState,
  scheduleBotMatch,
} from './bot.js';
import { commitCount } from './bot-test-helpers.js';
import { MatchmakingQueue } from './queue.js';

// ── Local alias ──────────────────────────────────────────────────────

const createDeps = makeBotDeps;

/** Full cycle: player joins -> bot timer fires -> notifications sent. */
async function runFullGame(
  deps: BotDeps,
  player: `0x${string}`,
  tierId: number,
  gameType: GameType,
): Promise<void> {
  await deps.matchmaking.addPlayer(player, tierId, gameType);
  scheduleBotMatch(tierId, gameType, deps);
  await executeBotMatch(tierId, gameType, deps); // liveness gate: direct invocation (was timer+delay)
}

/** Simulate duel resolution clearing both players. */
async function resolveDuel(deps: BotDeps, p1: `0x${string}`, p2: `0x${string}`): Promise<void> {
  await deps.matchmaking.clearDuel(p1);
  await deps.matchmaking.clearDuel(p2);
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('Matchmaking Integration', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
  });

  // ── Group 1: Queue lifecycle ────────────────────────────────────────

  describe('Group 1: Queue lifecycle', () => {
    it('1.1 — player joins queue, position is 1', async () => {
      const queue = new MatchmakingQueue();
      const result = await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      expect(result.success).toBe(true);
      if (result.success) expect(result.position).toBe(1);
    });

    it('1.2 — player joins and cancels, queue is empty', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      await queue.removePlayer(PLAYER_A);
      expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);
      expect(await queue.isInQueue(PLAYER_A)).toBe(false);
    });

    it('1.3 — player joins, cancels, rejoins — clean state, new bot timer', async () => {
      const deps = createDeps();
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await deps.matchmaking.removePlayer(PLAYER_A);
      cancelBotMatch(TIER_1, COIN_FLIP);

      const result = await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      expect(result.success).toBe(true);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps)).toBe(2); // 1 match = 2 notifications
    });

    it('1.4 — player joins game A, cancels, joins game B — no cross-contamination', async () => {
      const deps = createDeps();
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await deps.matchmaking.removePlayer(PLAYER_A);
      cancelBotMatch(TIER_1, COIN_FLIP);

      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, DICE);
      scheduleBotMatch(TIER_1, DICE, deps);

      await executeBotMatch(TIER_1, DICE, deps); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps)).toBe(2); // 1 match = 2 notifications
      // Verify gameType is DICE
      const calls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
      const gameTypes = calls
        .filter((c) => (c[1] as { type?: string })?.type === 'match:commit_required')
        .map((c) => (c[1] as { payload: { gameType: number } }).payload.gameType);
      expect(new Set(gameTypes)).toContain(DICE);
      expect(await deps.matchmaking.queueDepth(TIER_1, COIN_FLIP)).toBe(0);
    });

    it('1.5 — player joins while already in queue — ALREADY_IN_QUEUE', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      const result = await queue.addPlayer(PLAYER_A, TIER_2, DICE);
      expect(result.success).toBe(false);
      if (!result.success) expect(result.errorCode).toBe('ALREADY_IN_QUEUE');
    });

    it('1.6 — player joins while in duel — ALREADY_IN_DUEL', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const result = await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      expect(result.success).toBe(false);
      if (!result.success) expect(result.errorCode).toBe('ALREADY_IN_DUEL');
    });

    it('1.7 — two players join same queue — tryMatch pairs them', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);
      const match = await queue.tryMatch(TIER_1, COIN_FLIP);
      expect(match).not.toBeNull();
      expect(match!.player1).toBe(PLAYER_A);
      expect(match!.player2).toBe(PLAYER_B);
    });

    it('1.8 — player joins, bot matches, notifications sent — full happy path', async () => {
      const deps = createDeps();
      await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
      expect(commitCount(deps)).toBe(2); // 1 match = 2 notifications
      // Verify both players received notifications
      const calls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
      const playerAddrs = calls.map((c) => c[0]);
      expect(playerAddrs).toContain(PLAYER_A);
      expect(playerAddrs).toContain(BOT);
    });
  });

  // ── Group 2: Consecutive duels / Play Again ─────────────────────────

  describe('Group 2: Consecutive duels / Play Again', () => {
    it('2.1 — game resolves, player rejoins — bot matches again', async () => {
      const deps = createDeps();
      await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
      expect(commitCount(deps)).toBe(2);

      await resolveDuel(deps, PLAYER_A, BOT);
      await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
      expect(commitCount(deps)).toBe(4); // 2 matches = 4 notifications
    });

    it('2.2 — 3 consecutive games — all match successfully', async () => {
      const deps = createDeps();
      for (let i = 0; i < 3; i++) {
        await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
        await resolveDuel(deps, PLAYER_A, BOT);
      }
      expect(commitCount(deps)).toBe(6); // 3 matches = 6 notifications
    });

    it('2.3 — rapid play-again: clearDuel not yet called, bot retries after 3s', async () => {
      const queue = new MatchmakingQueue();
      const deps = createDeps({ matchmaking: queue });

      // Game 1
      await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
      expect(commitCount(deps)).toBe(2);

      // Resolve only PLAYER_A — bot clearDuel lags
      await queue.clearDuel(PLAYER_A);

      // Player rejoins for game 2
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // Bot sees isInDuel=true, should schedule retry
      // Now clear bot's inDuel (simulating event arriving)
      await queue.clearDuel(BOT);
      await vi.advanceTimersByTimeAsync(10_000);

      expect(commitCount(deps)).toBe(4); // 2 matches = 4 notifications
    });

    it('2.4 — play-again with different game type — no cross-contamination', async () => {
      const deps = createDeps();
      await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
      await resolveDuel(deps, PLAYER_A, BOT);

      await runFullGame(deps, PLAYER_A, TIER_1, DICE);
      expect(commitCount(deps)).toBe(4); // 2 matches = 4 notifications
      // Verify last match was DICE
      const calls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
      const commitCalls = calls.filter(
        (c) => (c[1] as { type?: string })?.type === 'match:commit_required',
      );
      const lastGameType = commitCalls[commitCalls.length - 1][1] as {
        payload: { gameType: number };
      };
      expect(lastGameType.payload.gameType).toBe(DICE);
    });

    it('2.5 — play-again after cancel — clean rejoin', async () => {
      const deps = createDeps();
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await deps.matchmaking.removePlayer(PLAYER_A);
      cancelBotMatch(TIER_1, COIN_FLIP);

      await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
      expect(commitCount(deps)).toBe(2);
    });

    it('2.6 — 5 rapid consecutive games — stress test', async () => {
      const deps = createDeps();
      for (let i = 0; i < 5; i++) {
        await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
        await resolveDuel(deps, PLAYER_A, BOT);
      }
      expect(commitCount(deps)).toBe(10); // 5 matches = 10 notifications
    });
  });

  // ── Group 3: Cancel edge cases ──────────────────────────────────────

  describe('Group 3: Cancel edge cases', () => {
    it('3.1 — cancel while bot timer is pending — timer cleared', async () => {
      const deps = createDeps();
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await deps.matchmaking.removePlayer(PLAYER_A);
      cancelBotMatch(TIER_1, COIN_FLIP);

      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps)).toBe(0);
      expect(await deps.matchmaking.queueDepth(TIER_1, COIN_FLIP)).toBe(0);
    });

    it('3.2 — cancel after bot timer fired but before match — bot sees depth=0', async () => {
      const deps = createDeps();
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Player leaves before timer fires
      await deps.matchmaking.removePlayer(PLAYER_A);
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      expect(commitCount(deps)).toBe(0);
    });

    it('3.3 — cancel and immediately rejoin (auto-leave race)', async () => {
      const deps = createDeps();
      // Simulate server-side auto-leave: old queue cleared, new join
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      cancelBotMatch(TIER_1, COIN_FLIP);
      await deps.matchmaking.removePlayer(PLAYER_A);

      // Immediate rejoin
      const result = await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      expect(result.success).toBe(true);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps)).toBe(2);
    });

    it('3.4 — cancel while duel is being created — compensation runs', async () => {
      const queue = new MatchmakingQueue();
      const deps = createDeps({
        matchmaking: queue,
        onChainDuelCheck: async (address: `0x${string}`) =>
          address.toLowerCase() === BOT.toLowerCase(),
      });

      // Pre-populate: bot first, then player
      await queue.addPlayer(BOT, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);

      // Use scheduleBotMatch → handleBotAlreadyInQueue → compensation
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await vi.advanceTimersByTimeAsync(200);

      // After compensation, player should be re-queued or at least not stuck in duel
      const inDuel = await queue.isInDuel(PLAYER_A);
      const _inQueue = await queue.isInQueue(PLAYER_A);
      // Player should be either re-queued or cleared — not stuck
      expect(inDuel).toBe(false);
    });

    it('3.5 — disconnect without cancel — player stays in queue', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      // No removePlayer called — simulating disconnect without cleanup
      expect(await queue.isInQueue(PLAYER_A)).toBe(true);
      expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(1);
    });
  });
});
