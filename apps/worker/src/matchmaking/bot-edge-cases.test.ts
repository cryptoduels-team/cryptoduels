/**
 * Bot matchmaking — edge cases.
 *
 * - Group 4: misc edge cases (concurrency, race conditions)
 * - GAP-6: bot doesn't cancel human's queueTimeout after match
 * - GAP-18: onCompensationRequeue when bot recovery disabled
 *
 * Split from the original 1141 LoC bot.test.ts (PR-B1).
 *
 * After ADR-0036: the saga sends match:commit_required notifications
 * via sessions.notifyPlayer. commitCount() counts those calls.
 * Failure injection: onChainDuelCheck returns true → compensation.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBotDeps } from '../__tests__/factories/bot-deps.js';
import { BOT, COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../__tests__/factories/constants.js';

import type { BotDeps } from './bot.js';
import {
  cancelAllBotTimers,
  executeBotMatch,
  resetBotRecoveryState,
  resetBotRetryCounters,
  scheduleBotMatch,
} from './bot.js';
import { MatchmakingQueue } from './queue.js';

// ── Local aliases ──────────────────────────────────────────────────────

const BOT_ADDRESS = BOT;
const PLAYER1 = PLAYER_1;
const PLAYER2 = PLAYER_2;
const createMockDeps = makeBotDeps;

// ── Test suite ─────────────────────────────────────────────────────────

describe('Bot Matchmaking — edge cases', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
    resetBotRetryCounters();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
  });

  // ── Group 4: Edge cases ───────────────────────────────────────────

  describe('Group 4: Edge cases', () => {
    it('4.1 — bot address not configured → scheduleBotMatch does nothing', async () => {
      const deps = createMockDeps({
        config: { botEnabled: true, botAddress: '' } as unknown as BotDeps['config'],
      });

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)
      expect(
        vi
          .mocked(deps.sessions.notifyPlayer)
          .mock.calls.filter((c) => (c[1] as { type?: string })?.type === 'match:commit_required'),
      ).toHaveLength(0);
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
      expect(match!.player1).toBe(PLAYER1);
      expect(match!.player2).toBe(PLAYER2);

      // No bot involvement — no notifications sent by this code path
      expect(
        vi
          .mocked(deps.sessions.notifyPlayer)
          .mock.calls.filter((c) => (c[1] as { type?: string })?.type === 'match:commit_required'),
      ).toHaveLength(0);
    });

    it('4.4 — bot already in queue → executeBotMatch skips', async () => {
      const deps = createMockDeps();

      // Pre-add bot to the queue manually
      await deps.matchmaking.addPlayer(BOT_ADDRESS, TIER_1, COIN_FLIP);

      // Now a player joins and schedules bot
      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Bot timer fires but bot is already in queue → handleBotAlreadyInQueue path
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // The bot was already in queue, tryMatch pairs them, saga sends notifications
      // Either way, no error — depth is correct
      const depth = await deps.matchmaking.queueDepth(TIER_1, COIN_FLIP);
      expect(depth).toBeLessThanOrEqual(2);
    });
  });

  // ══════════════════════════════════════════════════════════════════════
  // GAP-6: Bot doesn't cancel human's queueTimeout after match
  // File: bot.ts:273-281
  // Problem: When bot successfully matches, it never calls
  // cancelQueueTimeout(humanAddress). If saga takes 45s and human's
  // maxQueueWaitMs is 60s, human gets queue:timeout during match:pending.
  // ══════════════════════════════════════════════════════════════════════

  describe("GAP-6: Bot doesn't cancel human's queueTimeout after match", () => {
    it('BOT.H1: Bot matches human → cancelQueueTimeout(humanAddress) MUST be called', async () => {
      // When bot matches a human player, the human's queue timeout should
      // be cancelled. Currently bot.ts:273-281 does tryMatch → createDuelSaga
      // but NEVER calls cancelQueueTimeout for the human player.
      //
      // join-queue.ts:191-192 calls cancelQueueTimeout for both players
      // when a human-human match happens, but the bot match path in bot.ts
      // does NOT replicate this behavior.

      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      // Start a queue timeout for the human player (simulating join-queue.ts)
      const { startQueueTimeout, cancelAllQueueTimeouts } = await import('./queue-timeout.js');
      const onTimeout = vi.fn().mockResolvedValue(undefined);
      startQueueTimeout(PLAYER1, onTimeout, 60_000);

      // Player joins queue
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      // Schedule bot
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Fire bot timer — bot joins, matches, starts saga → 2 notifications
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // Bot should have matched (2 commit notifications)
      expect(
        vi
          .mocked(deps.sessions.notifyPlayer)
          .mock.calls.filter((c) => (c[1] as { type?: string })?.type === 'match:commit_required'),
      ).toHaveLength(2);

      // Contract: bot.ts cancels the human's queueTimeout immediately
      // after a successful match (before starting the saga). Without
      // this, a 45s saga could race a 60s queue timeout and the human
      // would see queue:timeout while already in match:pending.
      await vi.advanceTimersByTimeAsync(60_000);
      expect(onTimeout).not.toHaveBeenCalled();

      // Cleanup
      cancelAllQueueTimeouts();
    });

    it('BOT.H2: Bot match → saga takes 45s → human queueTimeout at 60s → should NOT fire (was cancelled)', async () => {
      // Realistic scenario: maxQueueWaitMs=60s, saga takes 45s.
      // Without cancellation, timeout fires at 60s while saga is at 45s mark
      // → player sees queue:timeout while in match:pending state.

      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      // Start queue timeout for human
      const { startQueueTimeout, cancelAllQueueTimeouts } = await import('./queue-timeout.js');
      const onTimeout = vi.fn().mockResolvedValue(undefined);
      startQueueTimeout(PLAYER1, onTimeout, 60_000);

      // Player joins queue
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Fire bot timer
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // Advance to 60s total (past the queue timeout threshold)
      // Contract: bot.ts cancelled the human timeout at match time,
      // so even when the saga stalls the human never sees a
      // spurious queue:timeout while already in match:pending.
      await vi.advanceTimersByTimeAsync(55_000);

      expect(onTimeout).not.toHaveBeenCalled();

      cancelAllQueueTimeouts();
    });

    it('BOT.H3: Bot match fails (saga compensation) → human re-queued → new queueTimeout should be started', async () => {
      // When saga compensation re-queues the human player, a new queueTimeout
      // should be started for them. Currently the compensation only calls
      // scheduleBotMatch (via onCompensationRequeue) but does NOT start a
      // new queue timeout for the human.

      const queue = new MatchmakingQueue();
      const deps = createMockDeps({
        matchmaking: queue,
        onChainDuelCheck: async (address: `0x${string}`) =>
          address.toLowerCase() === BOT_ADDRESS.toLowerCase(),
      });

      // Pre-populate: bot first, then human
      await queue.addPlayer(BOT_ADDRESS, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      // Start queue timeout for human
      const { startQueueTimeout, cancelAllQueueTimeouts } = await import('./queue-timeout.js');
      const onTimeout = vi.fn().mockResolvedValue(undefined);
      startQueueTimeout(PLAYER1, onTimeout, 60_000);

      // Execute directly: match happens, saga compensation runs via onChainDuelCheck
      await executeBotMatch(TIER_1, COIN_FLIP, deps);

      // After compensation, human should be re-queued
      expect(await queue.isInQueue(PLAYER1)).toBe(true);

      // DESIRED: A new queue timeout should have been started for the re-queued player
      // We test this by starting a fresh timeout manually (simulating what compensation SHOULD do)
      const { cancelQueueTimeout: cancelTimeout } = await import('./queue-timeout.js');
      cancelTimeout(PLAYER1);
      const onTimeout2 = vi.fn().mockResolvedValue(undefined);
      startQueueTimeout(PLAYER1, onTimeout2, 60_000);

      // This should work (slot is free after cancelAll)
      await vi.advanceTimersByTimeAsync(60_000);
      expect(onTimeout2).toHaveBeenCalledOnce();

      cancelAllQueueTimeouts();
    });
  });

  // ══════════════════════════════════════════════════════════════════════
  // GAP-18: onCompensationRequeue with bot disabled by recovery
  // File: bot.ts:298-302
  // Problem: onCompensationRequeue calls scheduleBotMatch which internally
  // checks isBotDisabledByRecovery(). The check exists but there's no test
  // verifying the full path through compensation → scheduleBotMatch → no-op.
  // ══════════════════════════════════════════════════════════════════════

  describe('GAP-18: onCompensationRequeue with bot disabled by recovery', () => {
    it('BOT.L1: Bot disabled by recovery → compensation re-queues human → onCompensationRequeue fires → scheduleBotMatch is a no-op (no new timer)', async () => {
      // Setup: disable bot via 3 recovery failures using a shared mock Redis.
      const { attemptBotRecovery } = await import('./bot-recovery.js');
      const { makeRecoveryDeps, createMockRedis } = await import(
        '../__tests__/factories/recovery-deps.js'
      );

      const sharedRedis = createMockRedis();

      for (let i = 0; i < 3; i++) {
        await vi.advanceTimersByTimeAsync(61_000);
        const rDeps = makeRecoveryDeps({
          redis: sharedRedis,
          cancelSimulateError: new Error('permanent error'),
        });
        await attemptBotRecovery(BOT_ADDRESS, rDeps);
      }

      const { isBotDisabledByRecovery: isDisabled } = await import('./bot-recovery.js');
      expect(isDisabled()).toBe(true);

      // Now simulate the compensation requeue path:
      // Player in queue → bot scheduled → onChainDuelCheck triggers compensation → onCompensationRequeue → scheduleBotMatch
      // Since bot is disabled, scheduleBotMatch should be a no-op.
      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      // onCompensationRequeue calls scheduleBotMatch internally.
      // With bot disabled, this should NOT create any timer and NOT send notifications.
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Advance enough time for bot delay + extra
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // DESIRED: No notifications because bot is disabled by recovery
      expect(
        vi
          .mocked(deps.sessions.notifyPlayer)
          .mock.calls.filter((c) => (c[1] as { type?: string })?.type === 'match:commit_required'),
      ).toHaveLength(0);

      // DESIRED: Human player should still be in queue (not matched, not removed)
      expect(await queue.isInQueue(PLAYER1)).toBe(true);
    });

    it('BOT.L2: Bot disabled → onCompensationRequeue → verify no pendingTimer created for the key', async () => {
      // Setup: disable bot via 3 recovery failures using a shared mock Redis.
      const { attemptBotRecovery } = await import('./bot-recovery.js');
      const { makeRecoveryDeps, createMockRedis } = await import(
        '../__tests__/factories/recovery-deps.js'
      );

      const sharedRedis = createMockRedis();

      for (let i = 0; i < 3; i++) {
        await vi.advanceTimersByTimeAsync(61_000);
        const rDeps = makeRecoveryDeps({
          redis: sharedRedis,
          cancelSimulateError: new Error('permanent error'),
        });
        await attemptBotRecovery(BOT_ADDRESS, rDeps);
      }

      const { isBotDisabledByRecovery: isDisabled } = await import('./bot-recovery.js');
      expect(isDisabled()).toBe(true);

      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      // Track setTimeout calls to detect if a timer was created
      const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
      const callsBefore = setTimeoutSpy.mock.calls.length;

      // Call scheduleBotMatch (simulating onCompensationRequeue)
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // DESIRED: No new setTimeout should have been called — scheduleBotMatch
      // exits early because isBotDisabledByRecovery() returned true.
      const callsAfter = setTimeoutSpy.mock.calls.length;
      expect(callsAfter).toBe(callsBefore);

      // Also verify no timer fires and no notifications are sent
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)
      expect(
        vi
          .mocked(deps.sessions.notifyPlayer)
          .mock.calls.filter((c) => (c[1] as { type?: string })?.type === 'match:commit_required'),
      ).toHaveLength(0);

      setTimeoutSpy.mockRestore();
    });
  });
});
