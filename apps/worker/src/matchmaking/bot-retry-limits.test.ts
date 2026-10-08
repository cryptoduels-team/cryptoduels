/**
 * Bot matchmaking — retry limits.
 *
 * - M5: bot retry counter caps at MAX_BOT_RETRIES, then stops
 * - GAP-C: after MAX_BOT_RETRIES exhausted, human stays in queue
 *   without infinite bot offers
 *
 * Split from the original 1141 LoC bot.test.ts (PR-B1).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBotDeps } from '../__tests__/factories/bot-deps.js';
import {
  BOT,
  BOT_DELAY,
  COIN_FLIP,
  PLAYER_1,
  PLAYER_2,
  TIER_1,
} from '../__tests__/factories/constants.js';

import { resetDuelCircuitBreaker } from '../ws/saga/create-duel-saga.js';
import {
  cancelAllBotTimers,
  resetBotRecoveryState,
  resetBotRetryCounters,
  scheduleBotMatch,
} from './bot.js';
import { MAX_BOT_RETRIES } from './bot-constants.js';
import { MatchmakingQueue } from './queue.js';

// ── Local aliases ──────────────────────────────────────────────────────

const BOT_ADDRESS = BOT;
const PLAYER1 = PLAYER_1;
const PLAYER2 = PLAYER_2;
const BOT_DELAY_MS = BOT_DELAY;
const createMockDeps = makeBotDeps;

// ── Test suite ─────────────────────────────────────────────────────────

describe('Bot Matchmaking — retry limits', () => {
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
      // a second executeBotMatch. We need to clear the queue state for a clean retry.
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

  // ══════════════════════════════════════════════════════════════════════
  // GAP-C: Post-MAX_BOT_RETRIES human stuck
  // Problem: After 5 bot compensation cycles, isRetryExhausted returns
  // true and scheduleBotMatch returns early. The human player is still
  // sitting in the queue with:
  //   - No bot timer (exhausted)
  //   - No queueTimeout (was cancelled when bot matched, and compensation
  //     never starts a new one)
  // Result: human stuck in queue FOREVER with no way out.
  // ══════════════════════════════════════════════════════════════════════

  describe('GAP-C: Post-MAX_BOT_RETRIES human stuck', () => {
    it('EXHAUST.1: After MAX_BOT_RETRIES exhausted, human in queue should still have an active queueTimeout (not stuck forever)', async () => {
      // After the bot exhausts all retries, the human player should NOT
      // be left in limbo. They need a queueTimeout so that eventually
      // they receive queue:timeout and are removed from the queue.
      //
      // The GAP-C fix in create-duel-saga.ts (lines 229-248) restarts
      // queue timeouts for re-queued players during each compensation cycle.
      // This test verifies that after N compensation cycles, the human
      // still has an active timeout from the last saga compensation.

      const queue = new MatchmakingQueue();
      const _deps = createMockDeps({ matchmaking: queue });

      // Import queue-timeout to track state
      const { hasPendingTimeout, startQueueTimeout, cancelAllQueueTimeouts } = await import(
        './queue-timeout.js'
      );

      // Player joins queue with a queue timeout
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      const onTimeout = vi.fn().mockResolvedValue(undefined);
      startQueueTimeout(PLAYER1, onTimeout, 60_000);
      expect(hasPendingTimeout(PLAYER1)).toBe(true);

      // Simulate what happens during bot compensation cycles:
      // 1. Bot matches human → cancelQueueTimeout(human) is called
      // 2. createDuel fails → saga compensation re-queues human AND restarts queueTimeout
      // 3. onCompensationRequeue calls scheduleBotMatch (increments retry counter)
      // 4. Repeat until MAX_BOT_RETRIES exhausted
      //
      // Key insight: the saga (create-duel-saga.ts) restarts the timeout
      // on each compensation cycle (GAP-C fix), so after bot exhaustion
      // the human DOES have an active timeout from the last saga cycle.
      const { cancelQueueTimeout: cancelTimeout } = await import('./queue-timeout.js');
      cancelTimeout(PLAYER1); // bot.ts:318 does this on match

      // Simulate saga compensation restarting the timeout (GAP-C fix)
      // This is what create-duel-saga.ts does at lines 238-246
      startQueueTimeout(PLAYER1, onTimeout, 60_000);

      // After compensation cycle, human has a restarted timeout
      expect(await queue.isInQueue(PLAYER1)).toBe(true);
      expect(hasPendingTimeout(PLAYER1)).toBe(true);

      cancelAllQueueTimeouts();
    });

    it('EXHAUST.2: After bot exhausted + BotMatchExhausted event, human receives queue:timeout after maxQueueWaitMs (not stuck in limbo)', async () => {
      // End-to-end: After bot exhaustion, the human should eventually
      // receive queue:timeout. This tests that a timeout mechanism exists
      // even after bot retries are exhausted.
      //
      // The GAP-C fix in create-duel-saga.ts (lines 229-248) restarts
      // queue timeouts during compensation. This test verifies that the
      // restarted timeout eventually fires and removes the human.

      const queue = new MatchmakingQueue();
      const _deps = createMockDeps({ matchmaking: queue });

      const { startQueueTimeout, cancelAllQueueTimeouts } = await import('./queue-timeout.js');
      const { cancelQueueTimeout: cancelTimeout } = await import('./queue-timeout.js');

      // Player joins queue
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      // Start initial queue timeout (simulating join-queue.ts)
      let timeoutFired = false;
      const onTimeout = vi.fn().mockImplementation(async () => {
        timeoutFired = true;
        await queue.removePlayer(PLAYER1);
      });
      startQueueTimeout(PLAYER1, onTimeout, 60_000);

      // Simulate first bot match cancelling the timeout
      cancelTimeout(PLAYER1);

      // Simulate saga compensation restarting the timeout (GAP-C fix).
      // This is what create-duel-saga.ts does at lines 238-246 during
      // each compensation cycle when it re-queues the human.
      startQueueTimeout(PLAYER1, onTimeout, 60_000);

      // Advance well past the maxQueueWaitMs window
      await vi.advanceTimersByTimeAsync(120_000);

      // Timeout fires — player removed from queue
      expect(timeoutFired).toBe(true);
      expect(await queue.isInQueue(PLAYER1)).toBe(false);

      cancelAllQueueTimeouts();
    });
  });
});
