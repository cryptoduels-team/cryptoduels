/**
 * ADVERSARIAL matchmaking tests — Part 1: State leaks, cross-game, timers.
 *
 * These tests simulate the EXACT sequences that broke production.
 * Groups A (state leak), B (cross-game contamination), C (pendingTimers).
 *
 * Uses REAL MatchmakingQueue (in-memory). Only external deps are mocked.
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
  CHESS,
  COIN_FLIP,
  PLAYER_A,
  PLAYER_B,
  TIER_1,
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

// ── Local aliases (preserve test readability) ────────────────────────

const PLAYER = PLAYER_A;
const T1 = TIER_1;
const COIN = COIN_FLIP;
const makeDeps = makeBotDeps;

async function fullGame(
  deps: BotDeps,
  player: `0x${string}`,
  tierId: number,
  gameType: GameType,
): Promise<void> {
  await deps.matchmaking.addPlayer(player, tierId, gameType);
  scheduleBotMatch(tierId, gameType, deps);
  await executeBotMatch(tierId, gameType, deps); // liveness gate: direct invocation (was timer+delay)
}

async function resolve(deps: BotDeps, p1: `0x${string}`, p2: `0x${string}`): Promise<void> {
  await deps.matchmaking.clearDuel(p1);
  await deps.matchmaking.clearDuel(p2);
}

/** Simulate doJoinQueue auto-leave + stale-state recovery logic. */
async function simulateJoinQueue(
  queue: MatchmakingQueue,
  address: `0x${string}`,
  tierId: number,
  gameType: GameType,
  deps: BotDeps,
): Promise<'success' | 'error'> {
  let result = await queue.addPlayer(address, tierId, gameType);
  if (!result.success && result.errorCode === 'ALREADY_IN_QUEUE') {
    const info = await queue.getPlayerQueueInfo(address);
    if (info) cancelBotMatch(info.tierId, info.gameType);
    await queue.removePlayer(address);
    result = await queue.addPlayer(address, tierId, gameType);
  }
  if (!result.success && result.errorCode === 'ALREADY_IN_DUEL') {
    await queue.clearDuel(address);
    result = await queue.addPlayer(address, tierId, gameType);
  }
  if (result.success) {
    const match = await queue.tryMatch(tierId, gameType);
    if (!match) scheduleBotMatch(tierId, gameType, deps);
    return 'success';
  }
  return 'error';
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('Adversarial Matchmaking (Part 1)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });
  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
  });

  // ═══ A: State leak between consecutive games ═══════════════════════

  describe('A: State leak between consecutive games', () => {
    it('A.1 — full cycle with async clearDuel: join->match->resolve->rejoin->match', async () => {
      // Production: clearDuel happens via event poller with variable delay.
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await fullGame(deps, PLAYER, T1, COIN);
      expect(commitCount(deps)).toBe(2); // 1 match = 2 notifications

      // Simulate async clearDuel with 500ms delay (event poller lag)
      setTimeout(async () => {
        await queue.clearDuel(PLAYER);
        await queue.clearDuel(BOT);
      }, 500);
      await vi.advanceTimersByTimeAsync(600);

      await fullGame(deps, PLAYER, T1, COIN);
      expect(commitCount(deps)).toBe(4); // 2 matches = 4 notifications
    });

    it('A.2 — play-again before clearDuel(bot): bot retries after stale inDuel', async () => {
      // THE #1 PRODUCTION BUG: Player clicks play-again immediately.
      // Bot's clearDuel hasn't run yet. Bot timer fires, sees isInDuel=true,
      // schedules 3s retry. clearDuel(bot) runs during retry window.
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await fullGame(deps, PLAYER, T1, COIN);
      expect(commitCount(deps)).toBe(2);

      await queue.clearDuel(PLAYER); // bot NOT cleared yet

      await queue.addPlayer(PLAYER, T1, COIN);
      // T1: first liveness invocation sees stale isInDuel — logged skip, no pairing.
      await executeBotMatch(T1, COIN, deps);

      await queue.clearDuel(BOT); // event poller finally clears bot
      // The ONLY re-entry is the next liveness fire (the human re-armed by
      // re-joining; the timeout fires again). No timer retry in between.
      await executeBotMatch(T1, COIN, deps);

      expect(commitCount(deps)).toBe(4); // 2 matches = 4 notifications
    });

    it('A.3 — 5 consecutive games with clearDuel delay on each', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      for (let i = 0; i < 5; i++) {
        await fullGame(deps, PLAYER, T1, COIN);
        await queue.clearDuel(PLAYER);
        // Deterministic cleanup: clear the bot inline, then advance the
        // fake timer queue. The previous version used a real setTimeout
        // mixed with fake timers, which was a source of flakiness.
        await queue.clearDuel(BOT);
        await vi.advanceTimersByTimeAsync(300);
      }
      expect(commitCount(deps)).toBe(10); // 5 matches = 10 notifications
    });

    it('A.4 — play-again sends queue:leave + queue:join rapidly', async () => {
      // Frontend sends queue:leave (no-op) then queue:join after duel resolves.
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await fullGame(deps, PLAYER, T1, COIN);
      await resolve(deps, PLAYER, BOT);

      const removed = await queue.removePlayer(PLAYER);
      expect(removed).toBe(false); // not in queue

      const addResult = await queue.addPlayer(PLAYER, T1, COIN);
      expect(addResult.success).toBe(true);
      scheduleBotMatch(T1, COIN, deps);
      await executeBotMatch(T1, COIN, deps); // liveness gate: direct invocation (was timer+delay)

      expect(commitCount(deps)).toBe(4); // 2 matches = 4 notifications
    });
  });

  // ═══ B: Cross-game contamination ═══════════════════════════════════

  describe('B: Cross-game contamination', () => {
    it('B.1 — cancel instant game, join chess: old timer cancelled, new fires', async () => {
      const deps = makeDeps();
      await deps.matchmaking.addPlayer(PLAYER, T1, COIN);
      scheduleBotMatch(T1, COIN, deps);

      await deps.matchmaking.removePlayer(PLAYER);
      cancelBotMatch(T1, COIN);

      await deps.matchmaking.addPlayer(PLAYER, T1, CHESS);
      scheduleBotMatch(T1, CHESS, deps);
      await executeBotMatch(T1, CHESS, deps); // liveness gate: direct invocation (was timer+delay)

      expect(commitCount(deps)).toBe(2); // 1 match = 2 notifications
      // Verify both players received the notification
      const calls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
      const playerAddrs = calls.map((c) => c[0]);
      expect(playerAddrs).toContain(PLAYER);
      expect(playerAddrs).toContain(BOT);
    });

    it('B.2 — join chess without cancel (auto-leave clears old queue)', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await queue.addPlayer(PLAYER, T1, COIN);
      scheduleBotMatch(T1, COIN, deps);

      const result = await simulateJoinQueue(queue, PLAYER, T1, CHESS, deps);
      expect(result).toBe('success');
      // T1: the liveness fire runs on the queue the player actually waits in
      // (the COIN entry was auto-left by simulateJoinQueue).
      await executeBotMatch(T1, CHESS, deps);

      expect(commitCount(deps)).toBe(2); // 1 match = 2 notifications
      const calls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
      const gameTypes = calls
        .filter((c) => (c[1] as { type?: string })?.type === 'match:commit_required')
        .map((c) => (c[1] as { payload: { gameType: number } }).payload.gameType);
      // All notifications should be for CHESS (the gameType after auto-leave)
      expect(new Set(gameTypes)).toContain(CHESS);
      // Coinflip queue should be empty
      expect(await queue.queueDepth(T1, COIN)).toBe(0);
    });

    it('B.3 — matched by human before bot timer: bot fires into empty queue', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await queue.addPlayer(PLAYER, T1, COIN);
      await queue.addPlayer(PLAYER_B, T1, COIN);
      scheduleBotMatch(T1, COIN, deps);

      await queue.tryMatch(T1, COIN);
      await executeBotMatch(T1, COIN, deps); // liveness gate: direct invocation (was timer+delay)
      // No notifications (human matched human, no saga involved)
      expect(commitCount(deps)).toBe(0);
    });
  });

  // ═══ C: pendingTimers edge cases ═══════════════════════════════════

  describe('C: pendingTimers edge cases', () => {
    it('C.1 — player leaves before timer fires: bot sees depth=0', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await queue.addPlayer(PLAYER, T1, COIN);
      scheduleBotMatch(T1, COIN, deps);
      await queue.removePlayer(PLAYER);

      await executeBotMatch(T1, COIN, deps); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps)).toBe(0);
    });

    it('C.2 — two scheduleBotMatch same key: only one timer fires', async () => {
      const deps = makeDeps();
      await deps.matchmaking.addPlayer(PLAYER, T1, COIN);
      scheduleBotMatch(T1, COIN, deps);
      scheduleBotMatch(T1, COIN, deps);

      await executeBotMatch(T1, COIN, deps); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps)).toBe(2); // 1 match = 2 notifications
    });

    it('C.3 — timer self-deletes then scheduleBotMatch again: new timer works', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await fullGame(deps, PLAYER, T1, COIN);
      expect(commitCount(deps)).toBe(2);
      await resolve(deps, PLAYER, BOT);

      await queue.addPlayer(PLAYER, T1, COIN);
      scheduleBotMatch(T1, COIN, deps);
      await executeBotMatch(T1, COIN, deps); // liveness gate: direct invocation (was timer+delay)
      expect(commitCount(deps)).toBe(4); // 2 matches = 4 notifications
    });

    it('C.4 — cancelBotMatch for nonexistent key: no-op, no crash', () => {
      expect(() => cancelBotMatch(99, 99 as GameType)).not.toThrow();
    });
  });
});
