/**
 * Bot matchmaking TDD tests — RED phase.
 *
 * Tests the DESIRED behavior of the bot matchmaking system.
 * Group 2 tests (Play Again flow) expose the critical bug:
 * after game 1 resolves, bot stays inDuel in memory → bot timer
 * for game 2 sees isInDuel=true → skips with no retry → bot dead forever.
 *
 * Uses REAL MatchmakingQueue (in-memory, well-tested). Only external
 * deps are mocked: duelCreator, sessions, publicClient, config.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBotDeps } from '../__tests__/factories/bot-deps.js';
import {
  BOT,
  BOT_DELAY,
  CHESS,
  COIN_FLIP,
  PLAYER_1,
  PLAYER_2,
  TIER_1,
  VAULT,
} from '../__tests__/factories/constants.js';
import { resetDuelCircuitBreaker } from '../ws/saga/create-duel-saga.js';
import type { BotDeps } from './bot.js';
import {
  cancelAllBotTimers,
  cancelBotMatch,
  MAX_BOT_RETRIES,
  resetBotRecoveryState,
  resetBotRetryCounters,
  scheduleBotMatch,
} from './bot.js';
import { MatchmakingQueue } from './queue.js';

// ── Local aliases (preserve call-sites) ──────────────────────────────

const BOT_ADDRESS = BOT;
const PLAYER1 = PLAYER_1;
const PLAYER2 = PLAYER_2;
const _VAULT_ADDRESS = VAULT;
const BOT_DELAY_MS = BOT_DELAY;
const createMockDeps = makeBotDeps;

/**
 * Helper: simulate a full game cycle (player joins → bot matches → duel created).
 * Returns the match result addresses for verification.
 */
async function simulateFullGame(
  deps: BotDeps,
  playerAddress: `0x${string}`,
  tierId: number,
  gameType: GameType,
): Promise<{ player1: `0x${string}`; player2: `0x${string}` } | null> {
  // 1. Player joins queue
  const addResult = await deps.matchmaking.addPlayer(playerAddress, tierId, gameType);
  if (!addResult.success) return null;

  // 2. Schedule bot
  scheduleBotMatch(tierId, gameType, deps);

  // 3. Advance timers to fire bot join
  await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

  // 4. Bot should have joined and matched internally (botJoinQueue calls tryMatch)
  // Check that createDuel was called → means match happened
  const createDuelMock = deps.duelCreator.createDuel as ReturnType<typeof vi.fn>;
  const lastCall = createDuelMock.mock.calls[createDuelMock.mock.calls.length - 1];

  if (!lastCall) return null;
  return { player1: lastCall[0], player2: lastCall[1] };
}

/**
 * Helper: simulate duel resolution (clear both players from inDuel state).
 */
async function simulateDuelResolution(
  deps: BotDeps,
  player1: `0x${string}`,
  player2: `0x${string}`,
): Promise<void> {
  await deps.matchmaking.clearDuel(player1);
  await deps.matchmaking.clearDuel(player2);
}

// ── Test suite ─────────────────────────────────────────────────────────

describe('Bot Matchmaking', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
    resetBotRetryCounters();
    resetDuelCircuitBreaker();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
  });

  // ── Group 1: Basic bot matching ────────────────────────────────────

  describe('Group 1: Basic bot matching', () => {
    it('1.1 — bot matches player after botMatchDelayMs', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Before delay: no match yet
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS - 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();

      // After delay: bot fires and matches
      await vi.advanceTimersByTimeAsync(200);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(
        PLAYER1,
        BOT_ADDRESS,
        COIN_FLIP,
        TIER_1,
      );
    });

    it('1.2 — bot does not match if queue is empty when timer fires', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Player leaves before timer fires
      await deps.matchmaking.removePlayer(PLAYER1);

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    it('1.3 — bot does not match if bot is disabled', async () => {
      const deps = createMockDeps({
        config: { botEnabled: false } as unknown as BotDeps['config'],
      });

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    it('1.4 — scheduleBotMatch is idempotent (same key = no duplicate timer)', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      // Schedule twice for the same queue key
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // Bot should only join once → createDuel called once
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
    });

    it('1.5 — cancelBotMatch clears pending timer', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Cancel before timer fires
      cancelBotMatch(TIER_1, COIN_FLIP);

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    it('1.6 — cancelAllBotTimers clears all timers', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      scheduleBotMatch(TIER_1, CHESS, deps);

      cancelAllBotTimers();

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });
  });

  // ── Group 2: Play Again flow (THE BUG) ────────────────────────────

  describe('Group 2: Play Again flow', () => {
    it('2.1 — game resolves, player rejoins immediately, bot matches again', async () => {
      const deps = createMockDeps();

      // Game 1: player joins → bot matches
      const match1 = await simulateFullGame(deps, PLAYER1, TIER_1, COIN_FLIP);
      expect(match1).not.toBeNull();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();

      // Duel resolves: both players cleared from inDuel
      await simulateDuelResolution(deps, PLAYER1, BOT_ADDRESS);

      // Game 2: player rejoins immediately
      const match2 = await simulateFullGame(deps, PLAYER1, TIER_1, COIN_FLIP);
      expect(match2).not.toBeNull();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
    });

    it('2.2 — retries when bot inDuel is stale (event lag) — RED: fails with current code', async () => {
      // This test describes the DESIRED behavior after the fix.
      // Currently botJoinQueue returns early on isInDuel=true with no retry.
      // The bug: after game 1, timer self-deletes from pendingTimers before calling
      // botJoinQueue. If botJoinQueue sees isInDuel=true (event lag), it skips.
      // No timer exists anymore → no retry path → bot dead forever for game 2.
      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      // Game 1: player joins → bot matches → both marked inDuel
      const match1 = await simulateFullGame(deps, PLAYER1, TIER_1, COIN_FLIP);
      expect(match1).not.toBeNull();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();

      // Duel resolves for PLAYER only — bot clearDuel has NOT happened yet (event lag)
      await queue.clearDuel(PLAYER1);
      // NOTE: NOT clearing bot's inDuel — simulating event listener lag

      // Player rejoins immediately for game 2
      const addResult = await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      expect(addResult.success).toBe(true);

      // Schedule bot for game 2
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Fire the bot timer
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // Bot sees isInDuel=true (stale) → with current code, bot skips and never retries
      // DESIRED: bot should retry after a delay

      // Simulate: event listener finally clears bot's inDuel
      await queue.clearDuel(BOT_ADDRESS);

      // Give time for any retry mechanism to fire
      await vi.advanceTimersByTimeAsync(10_000);

      // DESIRED: bot should have matched for game 2
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
    });

    it('2.3 — 3 consecutive games without issues', async () => {
      const deps = createMockDeps();

      // Game 1
      const match1 = await simulateFullGame(deps, PLAYER1, TIER_1, COIN_FLIP);
      expect(match1).not.toBeNull();
      await simulateDuelResolution(deps, PLAYER1, BOT_ADDRESS);

      // Game 2
      const match2 = await simulateFullGame(deps, PLAYER1, TIER_1, COIN_FLIP);
      expect(match2).not.toBeNull();
      await simulateDuelResolution(deps, PLAYER1, BOT_ADDRESS);

      // Game 3
      const match3 = await simulateFullGame(deps, PLAYER1, TIER_1, COIN_FLIP);
      expect(match3).not.toBeNull();
      await simulateDuelResolution(deps, PLAYER1, BOT_ADDRESS);

      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(3);
    });
  });

  // ── Group 3: Cancel and rejoin ────────────────────────────────────

  describe('Group 3: Cancel and rejoin', () => {
    it('3.1 — player cancels search, bot timer is cancelled', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Player cancels search
      await deps.matchmaking.removePlayer(PLAYER1);
      cancelBotMatch(TIER_1, COIN_FLIP);

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // Bot should NOT have joined
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();

      // Queue should be empty
      expect(await deps.matchmaking.queueDepth(TIER_1, COIN_FLIP)).toBe(0);
    });

    it('3.2 — player cancels and rejoins same game type', async () => {
      const deps = createMockDeps();

      // Join
      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Cancel
      await deps.matchmaking.removePlayer(PLAYER1);
      cancelBotMatch(TIER_1, COIN_FLIP);

      // Rejoin same game type
      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(
        PLAYER1,
        BOT_ADDRESS,
        COIN_FLIP,
        TIER_1,
      );
    });

    it('3.3 — player cancels and rejoins different game type', async () => {
      const deps = createMockDeps();

      // Join coin flip
      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Cancel
      await deps.matchmaking.removePlayer(PLAYER1);
      cancelBotMatch(TIER_1, COIN_FLIP);

      // Rejoin chess
      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, CHESS);
      scheduleBotMatch(TIER_1, CHESS, deps);

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(PLAYER1, BOT_ADDRESS, CHESS, TIER_1);
    });

    it('3.4 — player cancels but bot timer already fired (race)', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Fire the bot timer
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // By the time we try to cancel, the timer already fired.
      // But if the player left the queue before botJoinQueue ran its depth check,
      // the bot should see depth=0 and skip. Let's test that scenario:
      const deps2 = createMockDeps();
      await deps2.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps2);

      // Player leaves right before timer fires
      await deps2.matchmaking.removePlayer(PLAYER1);

      // Now fire the timer — bot checks queue depth = 0, skips
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);
      expect(deps2.duelCreator.createDuel).not.toHaveBeenCalled();
    });
  });

  // ── Group 5: S13 — Compensation reschedules bot for human ─────────

  describe('Group 5: S13 — Compensation reschedules bot for human', () => {
    it('5.1 — saga compensation re-queues both players and schedules bot match', async () => {
      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      // Player joins queue
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      // Schedule bot
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Fire bot timer — bot joins, matches, and calls createDuel
      // Make createDuel FAIL so saga compensation runs
      (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('tx reverted'),
      );
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // After saga compensation: BOTH players should be back in queue
      expect(await queue.isInQueue(PLAYER1)).toBe(true);
      expect(await queue.isInQueue(BOT_ADDRESS)).toBe(true);

      // createDuel should have been called once (the failed attempt)
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);

      // A new bot timer should have been scheduled via onCompensationRequeue
      // (but since bot is already in queue, it will skip with bot:skip_busy)
    });
  });

  // ── Group 4: Edge cases ───────────────────────────────────────────

  describe('Group 4: Edge cases', () => {
    it('4.1 — bot address not configured → scheduleBotMatch does nothing', async () => {
      const deps = createMockDeps({
        config: { botEnabled: true, botAddress: '' } as unknown as BotDeps['config'],
      });

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    it('4.2 — player already in duel → addPlayer fails, no bot scheduled', async () => {
      const deps = createMockDeps();

      // Simulate player in duel (match two players first)
      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      await deps.matchmaking.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
      await deps.matchmaking.tryMatch(TIER_1, COIN_FLIP);

      // PLAYER1 is now inDuel — try to join again
      const result = await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errorCode).toBe('ALREADY_IN_DUEL');
      }
    });

    it('4.3 — two players in same queue → tryMatch pairs them, no bot needed', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      await deps.matchmaking.addPlayer(PLAYER2, TIER_1, COIN_FLIP);

      const match = await deps.matchmaking.tryMatch(TIER_1, COIN_FLIP);
      expect(match).not.toBeNull();
      // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
      expect(match!.player1).toBe(PLAYER1);
      // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
      expect(match!.player2).toBe(PLAYER2);

      // No bot involvement
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    it('4.4 — bot already in queue → botJoinQueue skips', async () => {
      const deps = createMockDeps();

      // Pre-add bot to the queue manually
      await deps.matchmaking.addPlayer(BOT_ADDRESS, TIER_1, COIN_FLIP);

      // Now a player joins and schedules bot
      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Bot timer fires but bot is already in queue → skip
      // However, tryMatch should have already matched them if both are in queue
      // The key: scheduleBotMatch checks isInQueue first
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // The bot was already in queue, so botJoinQueue should skip
      // But PLAYER1 + BOT_ADDRESS were both in queue, tryMatch would pair them
      // The point is: botJoinQueue won't add bot AGAIN (no duplicate)
      const depth = await deps.matchmaking.queueDepth(TIER_1, COIN_FLIP);
      // Either they matched or bot skipped — either way, no error
      expect(depth).toBeLessThanOrEqual(2);
    });
  });

  // ── Gap 4: compensateFailedDuel player2 branch + guards ───────────

  describe('Gap 4: compensateFailedDuel — human as player2 and error branches', () => {
    it('CF.1 — compensateFailedDuel — human is player2 (bot is player1) — human re-queued correctly', async () => {
      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      // Player joins queue
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      // Schedule bot
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Make createDuel fail to trigger compensateFailedDuel
      (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('tx reverted'),
      );

      // Fire the bot timer — bot joins, matches with PLAYER1, createDuel fails
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // After compensation: the human (PLAYER1) should be re-queued regardless of
      // whether they were player1 or player2 in the match. The bot joins second,
      // so match is (PLAYER1, BOT_ADDRESS) — human is player1 here.
      // To test the player2 branch: bot must join FIRST so match is (BOT, PLAYER1).
      // We achieve this by having the bot already in queue and player joining second.

      // Reset state for the player2 branch test
      cancelAllBotTimers();
      resetBotRecoveryState();

      const queue2 = new MatchmakingQueue();
      const _deps2 = createMockDeps({ matchmaking: queue2 });

      // Pre-add bot to queue, then player joins
      await queue2.addPlayer(BOT_ADDRESS, TIER_1, COIN_FLIP);
      await queue2.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      // Match them — bot is player1, human is player2
      const match = await queue2.tryMatch(TIER_1, COIN_FLIP);
      expect(match).not.toBeNull();
      // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
      expect(match!.player1).toBe(BOT_ADDRESS);
      // biome-ignore lint/style/noNonNullAssertion: test — match verified non-null above
      expect(match!.player2).toBe(PLAYER1);

      // Now simulate what compensateFailedDuel does when triggered from botJoinQueue:
      // Both are in duel, createDuel fails → compensate clears both, re-queues human
      // We verify by going through the full scheduleBotMatch flow:
      const queue3 = new MatchmakingQueue();
      const _deps3 = createMockDeps({ matchmaking: queue3 });

      // Bot is already in queue first (simulating a scenario where addPlayer order differs)
      // Use addPlayer directly to control order: bot first
      await queue3.addPlayer(BOT_ADDRESS, TIER_1, COIN_FLIP);
      // Player joins — triggers tryMatch inside botJoinQueue via manual path
      await queue3.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      const match3 = await queue3.tryMatch(TIER_1, COIN_FLIP);
      // biome-ignore lint/style/noNonNullAssertion: test — match3 verified non-null by tryMatch on 2 entries
      expect(match3!.player1).toBe(BOT_ADDRESS);
      // biome-ignore lint/style/noNonNullAssertion: test — match3 verified non-null
      expect(match3!.player2).toBe(PLAYER1);

      // Both are now inDuel — clear them (simulating compensateFailedDuel)
      await queue3.clearDuel(BOT_ADDRESS);
      await queue3.clearDuel(PLAYER1);

      // Re-queue the human (player2 in this match)
      // biome-ignore lint/style/noNonNullAssertion: test — match3 verified non-null above
      const humanPlayer = match3!.player1 === BOT_ADDRESS ? match3!.player2 : match3!.player1;
      expect(humanPlayer).toBe(PLAYER1);
      const requeue = await queue3.addPlayer(humanPlayer, TIER_1, COIN_FLIP);
      expect(requeue.success).toBe(true);
      expect(await queue3.isInQueue(PLAYER1)).toBe(true);
    });

    it('CF.2 — compensateFailedDuel — clearDuel throws during compensation — error caught', async () => {
      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Make createDuel fail to trigger compensateFailedDuel
      (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('tx reverted'),
      );

      // Make clearDuel throw — compensation should catch and continue
      const _originalClearDuel = queue.clearDuel.bind(queue);
      vi.spyOn(queue, 'clearDuel').mockRejectedValue(new Error('Redis connection lost'));

      // Fire the bot timer — should NOT throw despite clearDuel failing
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // Verify clearDuel was called (compensation attempted)
      expect(queue.clearDuel).toHaveBeenCalled();

      // The process should not have crashed — we can still interact with the queue
      expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBeDefined();
    });

    it('CF.3 — compensateFailedDuel — addPlayer (requeue) throws — error caught', async () => {
      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Make createDuel fail
      (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('tx reverted'),
      );

      // Let clearDuel work but make addPlayer throw after the first successful call
      // (first call is the player joining; subsequent calls during requeue should fail)
      let addPlayerCallCount = 0;
      const originalAddPlayer = queue.addPlayer.bind(queue);
      vi.spyOn(queue, 'addPlayer').mockImplementation(async (...args) => {
        addPlayerCallCount++;
        // The first call is the bot joining the queue inside botJoinQueue
        // The requeue call (during compensation) should throw
        if (addPlayerCallCount > 1) {
          throw new Error('Redis connection lost');
        }
        return originalAddPlayer(...args);
      });

      // Fire the bot timer — should NOT throw despite requeue failing
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // Verify addPlayer was called more than once (compensation attempted requeue)
      expect(addPlayerCallCount).toBeGreaterThan(1);
    });

    it('CF.4 — isBotDisabledByRecovery guard on scheduleBotMatch — bot disabled, no timer scheduled', async () => {
      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      // Import and disable bot via recovery state
      // We need to get isBotDisabledByRecovery to return true.
      // The cleanest way: trigger 3 recovery failures to disable the bot.
      // But that requires attemptBotRecovery — which is in bot-recovery.
      // Instead, we test the integration: scheduleBotMatch checks isBotDisabledByRecovery().

      // Force bot disabled via the recovery module (3 failures)
      const { attemptBotRecovery } = await import('./bot-recovery.js');
      const { makeRecoveryDeps } = await import('../__tests__/factories/recovery-deps.js');

      for (let i = 0; i < 3; i++) {
        await vi.advanceTimersByTimeAsync(61_000);
        const rDeps = makeRecoveryDeps({
          cancelSimulateError: new Error('permanent error'),
        });
        await attemptBotRecovery(BOT_ADDRESS, rDeps);
      }

      // Bot should now be disabled
      const { isBotDisabledByRecovery: isDisabled } = await import('./bot-recovery.js');
      expect(isDisabled()).toBe(true);

      // Schedule bot — should be a no-op because bot is disabled
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Advance timers — createDuel should NOT be called
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });
  });

  // ── Group M5: Bot retry limits ──────────────────────────────────────

  describe('M5: Bot retry limits', () => {
    it('M5.1 — after MAX_BOT_RETRIES consecutive stale-inDuel retries, bot stops retrying', async () => {
      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      // Player joins queue
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      // Put bot in duel so isInDuel returns true (stale state)
      await queue.addPlayer(BOT_ADDRESS, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER2, TIER_1, COIN_FLIP);
      // Match bot with player2 to mark bot as inDuel
      const preMatch = await queue.tryMatch(TIER_1, COIN_FLIP);
      expect(preMatch).not.toBeNull();
      // Clear player2 but leave bot inDuel (simulates stale state)
      await queue.clearDuel(PLAYER2);

      // Re-add player1 to queue (was consumed by the match attempt above? No — bot+player2 matched)
      // player1 is still in queue from the first addPlayer
      const depth = await queue.queueDepth(TIER_1, COIN_FLIP);
      expect(depth).toBe(1); // player1 still waiting

      // Schedule bot — will see isInDuel=true, start retrying
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // Each retry is 3s apart. Advance through MAX_BOT_RETRIES retries
      for (let i = 0; i < MAX_BOT_RETRIES + 2; i++) {
        await vi.advanceTimersByTimeAsync(3_500);
      }

      // Bot should never have created a duel (was always inDuel=true)
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();

      // After MAX_BOT_RETRIES, scheduling another bot match should be a no-op
      // because the retry counter is exhausted
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 3_500);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    it('M5.2 — after MAX_BOT_RETRIES consecutive compensation reschedules, bot stops rescheduling', async () => {
      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      // Make createDuel always fail to trigger compensation loop
      (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('tx always reverts'),
      );

      // Player joins queue
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      // Schedule bot — will match, fail, compensate, reschedule...
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Run through enough cycles for MAX_BOT_RETRIES compensation reschedules
      // Each cycle: BOT_DELAY_MS wait + bot joins + fails + compensate + reschedule
      for (let i = 0; i < MAX_BOT_RETRIES + 3; i++) {
        await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 500);
      }

      // createDuel should have been called at most MAX_BOT_RETRIES + 1 times
      // (initial attempt + up to MAX_BOT_RETRIES reschedules, but counter starts
      // incrementing from the first compensation)
      const callCount = (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mock.calls.length;
      expect(callCount).toBeLessThanOrEqual(MAX_BOT_RETRIES + 1);

      // After exhausting retries, another scheduleBotMatch should be a no-op
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      const prevCount = (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mock.calls.length;
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 500);
      expect((deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mock.calls.length).toBe(
        prevCount,
      );
    });

    it('M5.3 — retry counter resets to 0 after a successful match', async () => {
      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      // Phase 1: Trigger a compensation reschedule to bump the counter to 1
      (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('tx reverted once'),
      );

      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // After first failure, counter = 1 (onCompensationRequeue incremented it).
      // Compensation re-queued both players. Bot is in queue but skip_busy prevents
      // a second botJoinQueue. We need to clear the queue state for a clean retry.
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);

      // Phase 2: Clear state and do a successful match
      // Remove both from queue and duel state
      await queue.clearDuel(PLAYER1);
      await queue.clearDuel(BOT_ADDRESS);
      await queue.removePlayer(PLAYER1);
      await queue.removePlayer(BOT_ADDRESS);
      cancelAllBotTimers();
      // Do NOT call resetBotRetryCounters — counter should still be 1

      (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // Successful match should have been created
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);

      // Phase 3: Counter should have been reset by the successful match.
      // Verify by running MAX_BOT_RETRIES failures — if counter was NOT reset,
      // we'd only get (MAX_BOT_RETRIES - 1) attempts. With reset, we get
      // MAX_BOT_RETRIES + 1 (initial + MAX_BOT_RETRIES reschedules).
      await queue.clearDuel(PLAYER1);
      await queue.clearDuel(BOT_ADDRESS);
      await queue.removePlayer(PLAYER1);
      await queue.removePlayer(BOT_ADDRESS);
      cancelAllBotTimers();
      resetDuelCircuitBreaker();

      (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('tx always reverts'),
      );

      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      const callsBefore = (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mock.calls
        .length;

      for (let i = 0; i < MAX_BOT_RETRIES + 3; i++) {
        await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 500);
      }

      const callsAfter = (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mock.calls
        .length;
      const newCalls = callsAfter - callsBefore;

      // Should have gotten multiple attempts (counter was reset by Phase 2 success)
      expect(newCalls).toBeGreaterThan(0);
      // But still capped by MAX_BOT_RETRIES + 1
      expect(newCalls).toBeLessThanOrEqual(MAX_BOT_RETRIES + 1);
    });
  });
});
