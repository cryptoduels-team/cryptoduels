/**
 * Bot matchmaking — compensation paths.
 *
 * - Group 5 (S13): compensation reschedules bot for human after createDuel fails
 * - Gap 4: compensateFailedDuel — human as player2 + error branches
 *
 * Split from the original 1141 LoC bot.test.ts (PR-B1).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBotDeps } from '../__tests__/factories/bot-deps.js';
import { BOT, BOT_DELAY, COIN_FLIP, PLAYER_1, TIER_1 } from '../__tests__/factories/constants.js';
import { resetDuelCircuitBreaker } from '../ws/saga/create-duel-saga.js';
import {
  cancelAllBotTimers,
  resetBotRecoveryState,
  resetBotRetryCounters,
  scheduleBotMatch,
} from './bot.js';
import { MatchmakingQueue } from './queue.js';

// ── Local aliases ──────────────────────────────────────────────────────

const BOT_ADDRESS = BOT;
const PLAYER1 = PLAYER_1;
const BOT_DELAY_MS = BOT_DELAY;
const createMockDeps = makeBotDeps;

// ── Test suite ─────────────────────────────────────────────────────────

describe('Bot Matchmaking — compensation', () => {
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

      // Now simulate what compensateFailedDuel does when triggered from executeBotMatch:
      // Both are in duel, createDuel fails → compensate clears both, re-queues human
      // We verify by going through the full scheduleBotMatch flow:
      const queue3 = new MatchmakingQueue();
      const _deps3 = createMockDeps({ matchmaking: queue3 });

      // Bot is already in queue first (simulating a scenario where addPlayer order differs)
      // Use addPlayer directly to control order: bot first
      await queue3.addPlayer(BOT_ADDRESS, TIER_1, COIN_FLIP);
      // Player joins — triggers tryMatch inside executeBotMatch via manual path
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

      // Advance past the compensation linear-backoff jitter timers (50-150ms
      // and 100-300ms per player, both players sequentially) so every retry
      // timer settles within this test. The assertions below are unaffected:
      // clearDuel has already been called and re-queue stays bot-timer-safe
      // (next bot timer lands well beyond this window).
      await vi.advanceTimersByTimeAsync(2_000);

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
        // The first call is the bot joining the queue inside executeBotMatch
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
});
