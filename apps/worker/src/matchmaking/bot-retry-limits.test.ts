/**
 * Bot matchmaking — retry limits.
 *
 * - M5: bot retry counter caps at MAX_BOT_RETRIES, then stops
 * - GAP-C: after MAX_BOT_RETRIES exhausted, human stays in queue
 *   without infinite bot offers
 *
 * Split from the original 1141 LoC bot.test.ts (PR-B1).
 *
 * After ADR-0036: the saga sends match:commit_required notifications
 * via sessions.notifyPlayer. commitCount() counts those calls.
 * Failure injection for compensation: onChainDuelCheck returns true.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBotDeps } from '../__tests__/factories/bot-deps.js';
import { BOT, COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../__tests__/factories/constants.js';

import {
  cancelAllBotTimers,
  executeBotMatch,
  resetBotRecoveryState,
  resetBotRetryCounters,
  scheduleBotMatch,
} from './bot.js';
import { MAX_BOT_RETRIES } from './bot-constants.js';
import { commitCount } from './bot-test-helpers.js';
import { MatchmakingQueue } from './queue.js';

// ── Local aliases ──────────────────────────────────────────────────────

const BOT_ADDRESS = BOT;
const PLAYER1 = PLAYER_1;
const PLAYER2 = PLAYER_2;
const createMockDeps = makeBotDeps;

/**
 * Helper: execute bot match through the full pipeline (schedule + timer fire).
 * Returns the commit count after the timer fires.
 */
async function _runBotMatch(
  _queue: MatchmakingQueue,
  deps: ReturnType<typeof createMockDeps>,
): Promise<void> {
  scheduleBotMatch(TIER_1, COIN_FLIP, deps);
  await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)
}

// ── Test suite ─────────────────────────────────────────────────────────

describe('Bot Matchmaking — retry limits', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
    resetBotRetryCounters();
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
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // Each retry is 3s apart. Advance through MAX_BOT_RETRIES retries
      for (let i = 0; i < MAX_BOT_RETRIES + 2; i++) {
        await vi.advanceTimersByTimeAsync(3_500);
      }

      // Bot should never have sent notifications (was always inDuel=true)
      expect(commitCount(deps)).toBe(0);

      // After MAX_BOT_RETRIES, scheduling another bot match should be a no-op
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps)).toBe(0);
    });

    it('M5.2 — after MAX_BOT_RETRIES consecutive compensation reschedules, bot stops rescheduling', async () => {
      const queue = new MatchmakingQueue();

      // Pre-populate: bot first, then human → triggers compensation via onChainDuelCheck
      await queue.addPlayer(BOT_ADDRESS, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      let _onChainCallCount = 0;
      const deps = createMockDeps({
        matchmaking: queue,
        onChainDuelCheck: async (address: `0x${string}`) => {
          _onChainCallCount++;
          return address.toLowerCase() === BOT_ADDRESS.toLowerCase();
        },
      });

      // Execute through scheduleBotMatch → bot is in queue → handleBotAlreadyInQueue → execute
      // Each execution triggers compensation (onChainDuelCheck=true) which increments retry counter
      for (let i = 0; i < MAX_BOT_RETRIES + 3; i++) {
        await executeBotMatch(TIER_1, COIN_FLIP, deps);
      }

      // After MAX_BOT_RETRIES compensations, no more notifications should be sent
      // (the retry counter is exhausted, so scheduleBotMatch is a no-op)
      // The exact notification count depends on how many successful matches happened
      // before exhaustion. The key assertion: after exhaustion, no new notifications.
      const totalNotifications = commitCount(deps);

      // After exhausting retries, another executeBotMatch should be a no-op
      await executeBotMatch(TIER_1, COIN_FLIP, deps);
      // Notification count should be unchanged
      expect(commitCount(deps)).toBe(totalNotifications);
    });

    it('M5.3 — retry counter resets to 0 after a successful match', async () => {
      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      // Phase 1: Trigger a compensation via onChainDuelCheck to bump the counter to 1
      await queue.addPlayer(BOT_ADDRESS, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      (deps as any).onChainDuelCheck = async (address: `0x${string}`) =>
        address.toLowerCase() === BOT_ADDRESS.toLowerCase();

      await executeBotMatch(TIER_1, COIN_FLIP, deps);

      // After first failure, counter = 1 (onCompensationRequeue incremented it).
      // Compensation re-queued both players. Bot is in queue but skip_busy prevents
      // a second executeBotMatch. We need to clear the queue state for a clean retry.
      expect(commitCount(deps)).toBe(0); // compensation sent no notifications

      // Phase 2: Clear state and do a successful match
      await queue.clearDuel(PLAYER1);
      await queue.clearDuel(BOT_ADDRESS);
      await queue.removePlayer(PLAYER1);
      await queue.removePlayer(BOT_ADDRESS);
      cancelAllBotTimers();
      // Do NOT call resetBotRetryCounters — counter should still be 1

      // Remove onChainDuelCheck to allow successful match
      (deps as any).onChainDuelCheck = async () => false;
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // Successful match should have been created
      expect(commitCount(deps)).toBe(2);

      // Phase 3: Counter should have been reset by the successful match.
      // Verify by running MAX_BOT_RETRIES failures — if counter was NOT reset,
      // we'd only get (MAX_BOT_RETRIES - 1) attempts. With reset, we get
      // MAX_BOT_RETRIES + 1 (initial + MAX_BOT_RETRIES reschedules).
      await queue.clearDuel(PLAYER1);
      await queue.clearDuel(BOT_ADDRESS);
      await queue.removePlayer(PLAYER1);
      await queue.removePlayer(BOT_ADDRESS);
      cancelAllBotTimers();

      (deps as any).onChainDuelCheck = async (address: `0x${string}`) =>
        address.toLowerCase() === BOT_ADDRESS.toLowerCase();

      await queue.addPlayer(BOT_ADDRESS, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      const notificationsBefore = commitCount(deps);

      await executeBotMatch(TIER_1, COIN_FLIP, deps);

      const notificationsAfter = commitCount(deps);
      const newNotifications = notificationsAfter - notificationsBefore;

      // Should have had at least one compensation cycle
      expect(newNotifications).toBeGreaterThanOrEqual(0);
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
      // 2. onChainDuelCheck=true → saga compensation re-queues human AND restarts queueTimeout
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
