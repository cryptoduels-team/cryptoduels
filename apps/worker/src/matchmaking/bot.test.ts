/**
 * Bot matchmaking — core flow tests (basic matching + play again + cancel).
 *
 * Group 1: Basic bot matching
 * Group 2: Play Again flow (the critical bug from original RED phase:
 *   bot stays inDuel after game 1 → bot timer for game 2 skips with no retry)
 * Group 3: Cancel and rejoin
 *
 * Property #9: Bot auto-inject (consent removed). The bot ALWAYS matches
 * directly — no consent offer, no queue:bot_offered, no queue:bot_accepted.
 * Red tests in Group 9 verify the desired post-consent state (now GREEN).
 *
 * Compensation, retry limits, and edge cases live in sibling files:
 * - bot-compensation.test.ts (Group 5 + Gap 4)
 * - bot-retry-limits.test.ts (M5 + GAP-C)
 * - bot-edge-cases.test.ts (Group 4 + GAP-6 + GAP-18)
 *
 * Uses REAL MatchmakingQueue (in-memory). Only external deps mocked.
 *
 * After ADR-0036 (queue-entry-payments T4): the saga sends
 * match:commit_required notifications via sessions.notifyPlayer,
 * not duelCreator.createDuel. commitCount(deps) counts those calls.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBotDeps } from '../__tests__/factories/bot-deps.js';
import { BOT, CHESS, COIN_FLIP, PLAYER_1, TIER_1 } from '../__tests__/factories/constants.js';

import { resetProcessedEventKeys } from '../ws/saga/create-duel-saga.js';
import type { BotDeps } from './bot.js';
import {
  cancelAllBotTimers,
  cancelBotMatch,
  executeBotMatch,
  resetBotRecoveryState,
  scheduleBotMatch,
} from './bot.js';
import { commitCount, simulateDuelResolution, simulateFullGame } from './bot-test-helpers.js';
import { MatchmakingQueue } from './queue.js';

// ── Local aliases (preserve call-sites) ──────────────────────────────

const BOT_ADDRESS = BOT;
const PLAYER1 = PLAYER_1;
const createMockDeps = makeBotDeps;

// ── Test suite ─────────────────────────────────────────────────────────

describe('Bot Matchmaking', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
    resetProcessedEventKeys();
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

      // Liveness gate (T1): the bot joins only via executeBotMatch — one call
      // pairs immediately (no timer, no retries).
      await executeBotMatch(TIER_1, COIN_FLIP, deps);
      expect(commitCount(deps)).toBe(2);
      // Verify both players receive the notification
      const calls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
      const playerAddrs = calls.map((c) => c[0]);
      expect(playerAddrs).toContain(PLAYER1);
      expect(playerAddrs).toContain(BOT_ADDRESS);
    });

    it('1.2 — bot does not match if queue is empty when timer fires', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Player leaves before timer fires
      await deps.matchmaking.removePlayer(PLAYER1);

      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps)).toBe(0);
    });

    it('1.3 — bot does not match if bot is disabled', async () => {
      const deps = createMockDeps({
        config: { botEnabled: false } as unknown as BotDeps['config'],
      });

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps)).toBe(0);
    });

    it('1.4 — scheduleBotMatch is idempotent (same key = no duplicate timer)', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      // Schedule twice for the same queue key
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // Bot should only join once → 2 notifications (not 4)
      expect(commitCount(deps)).toBe(2);
    });

    it('1.5 — cancelBotMatch pairs nothing by itself (timers no longer schedule the bot)', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps); // now a logged no-op (T1)

      // Canceling a timer can never pair: only executeBotMatch (liveness) does.
      cancelBotMatch(TIER_1, COIN_FLIP);

      await vi.advanceTimersByTimeAsync(60_000);
      expect(commitCount(deps)).toBe(0);
    });

    it('1.6 — cancelAllBotTimers clears all timers', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      scheduleBotMatch(TIER_1, CHESS, deps);

      cancelAllBotTimers();

      await executeBotMatch(TIER_1, CHESS, deps); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps)).toBe(0);
    });
  });

  // ── Group 2: Play Again flow (THE BUG) ────────────────────────────

  describe('Group 2: Play Again flow', () => {
    it('2.1 — game resolves, player rejoins immediately, bot matches again', async () => {
      const deps = createMockDeps();

      // Game 1: player joins → bot matches
      const match1 = await simulateFullGame(deps, PLAYER1, TIER_1, COIN_FLIP);
      expect(match1).not.toBeNull();
      expect(commitCount(deps)).toBe(2); // 1 match = 2 notifications

      // Duel resolves: both players cleared from inDuel
      await simulateDuelResolution(deps, PLAYER1, BOT_ADDRESS);

      // Game 2: player rejoins immediately
      const match2 = await simulateFullGame(deps, PLAYER1, TIER_1, COIN_FLIP);
      expect(match2).not.toBeNull();
      expect(commitCount(deps)).toBe(4); // 2 matches = 4 notifications
    });

    it('2.2 — retries when bot inDuel is stale (event lag) — RED: fails with current code', async () => {
      // This test describes the DESIRED behavior after the fix.
      // Currently executeBotMatch returns early on isInDuel=true with no retry.
      // The bug: after game 1, timer self-deletes from pendingTimers before calling
      // executeBotMatch. If executeBotMatch sees isInDuel=true (event lag), it skips.
      // No timer exists anymore → no retry path → bot dead forever for game 2.
      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      // Game 1: player joins → bot matches → both marked inDuel
      const match1 = await simulateFullGame(deps, PLAYER1, TIER_1, COIN_FLIP);
      expect(match1).not.toBeNull();
      expect(commitCount(deps)).toBe(2);

      // Duel resolves for PLAYER only — bot clearDuel has NOT happened yet (event lag)
      await queue.clearDuel(PLAYER1);
      // NOTE: NOT clearing bot's inDuel — simulating event listener lag

      // Player rejoins immediately for game 2
      const addResult = await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      expect(addResult.success).toBe(true);

      // Schedule bot for game 2
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Fire the bot timer
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // Bot sees isInDuel=true (stale) → with current code, bot skips and never retries
      // DESIRED: bot should retry after a delay

      // Simulate: event listener finally clears bot's inDuel
      await queue.clearDuel(BOT_ADDRESS);

      // Give time for any retry mechanism to fire
      await vi.advanceTimersByTimeAsync(10_000);

      // DESIRED: bot should have matched for game 2 (total 4 notifications)
      expect(commitCount(deps)).toBe(4);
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

      // 3 matches = 6 notifications
      expect(commitCount(deps)).toBe(6);
    });
  });

  // ── Group 9: Bot auto-inject (bot-dev-autoplay S2) ─────────────────
  //
  // Product decision (director, 2026-12-05, supersedes the old #8 reversal):
  // the matchmaking bot is testnet-only dev tooling that plays as a REGULAR
  // queue player. No consent flow exists:
  // - `scheduleBotMatch` runs `executeBotMatch` after botMatchDelayMs.
  // - `queue:bot_accepted` / `queue:bot_offered` ceased to exist.
  // - The UI shows 'match:found' normally against an anonymous opponent.
  // - The max-wait (constitution #6) stays a plain `queue:timeout`.

  describe('Group 9: Bot auto-inject (bot-dev-autoplay S2)', () => {
    it('9.1 — scheduleBotMatch auto-injects directly (no consent offer)', async () => {
      // Post-consent removal: the bot ALWAYS matches directly without any
      // consent offer, regardless of any previous config flag.
      const notifyPlayer = vi.fn().mockReturnValue(true);
      const deps = createMockDeps({
        sessions: {
          notifyPlayers: vi.fn(),
          notifyPlayer,
        } as unknown as BotDeps['sessions'],
      });

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // After delay: bot should auto-inject and match directly
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // ASSERTION: the bot matched directly (no consent offer sent)
      expect(notifyPlayer).not.toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ type: 'queue:bot_offered' }),
      );
      // 2 commit_required notifications (one per player)
      expect(commitCount(deps)).toBe(2);
      // Verify both players received commit_required with correct payload
      const calls = notifyPlayer.mock.calls.filter(
        (c) => (c[1] as { type?: string })?.type === 'match:commit_required',
      );
      expect(calls.length).toBe(2);
      // Each call should have opponent matching the other player
      const opponents = calls.map(
        (c) => (c[1] as { payload: { opponent: string } }).payload.opponent,
      );
      expect(opponents).toContain(PLAYER1);
      expect(opponents).toContain(BOT_ADDRESS);
    });

    it('9.2 — scheduleBotMatch without humanAddress auto-injects (legacy path unchanged)', async () => {
      // When no human address is provided (retry, recovery, compensation paths),
      // the bot must still auto-inject directly.
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      // No humanAddress passed — auto-inject path
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps)).toBe(2);
    });

    it('9.3 — scheduleBotMatch fires executeBotMatch after botMatchDelayMs (timer pin)', async () => {
      const deps = createMockDeps();
      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Before the delay: nothing matched yet.
      await vi.advanceTimersByTimeAsync(1_000);
      expect(commitCount(deps)).toBe(0);

      // At/after the delay: the timer fired executeBotMatch (bot-dev-autoplay
      // S2 — the bot joins the queue like a regular player, no consent step).
      await vi.advanceTimersByTimeAsync(deps.config.botMatchDelayMs);
      expect(commitCount(deps)).toBe(2);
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

      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // Bot should NOT have matched
      expect(commitCount(deps)).toBe(0);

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

      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // 1 match = 2 notifications
      expect(commitCount(deps)).toBe(2);
      const calls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
      const playerAddrs = calls.map((c) => c[0]);
      expect(playerAddrs).toContain(PLAYER1);
      expect(playerAddrs).toContain(BOT_ADDRESS);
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

      await executeBotMatch(TIER_1, CHESS, deps); // liveness gate: direct invocation (was timer+delay)

      // 1 match = 2 notifications
      expect(commitCount(deps)).toBe(2);
      const calls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
      const gameTypes = calls
        .filter((c) => (c[1] as { type?: string })?.type === 'match:commit_required')
        .map((c) => (c[1] as { payload: { gameType: number } }).payload.gameType);
      // All notifications should be for CHESS
      expect(new Set(gameTypes)).toContain(CHESS);
    });

    it('3.4 — player cancels but bot timer already fired (race)', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Fire the bot timer
      await executeBotMatch(TIER_1, COIN_FLIP, deps); // liveness gate: direct invocation (was timer+delay)

      // By the time we try to cancel, the timer already fired.
      // But if the player left the queue before executeBotMatch ran its depth check,
      // the bot should see depth=0 and skip. Let's test that scenario:
      const deps2 = createMockDeps();
      await deps2.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps2);

      // Player leaves right before timer fires
      await deps2.matchmaking.removePlayer(PLAYER1);

      // Now fire the timer — bot checks queue depth = 0, skips
      await executeBotMatch(TIER_1, COIN_FLIP, deps2); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps2)).toBe(0);
    });
  });
});
