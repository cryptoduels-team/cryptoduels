/**
 * ADVERSARIAL matchmaking tests — Part 2: Handler logic, lifecycle, stress.
 *
 * Groups D (auto-leave/stale-state), E (duel lifecycle timing), F (stress/chaos).
 *
 * Uses REAL MatchmakingQueue (in-memory). Only external deps are mocked.
 *
 * After ADR-0036: the saga sends match:commit_required notifications
 * via sessions.notifyPlayer, not duelCreator.createDuel. commitCount(deps)
 * counts those calls. One successful match = 2 notifications.
 * Failure injection: onChainDuelCheck returns true → compensation.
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

describe('Adversarial Matchmaking (Part 2)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });
  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
  });

  // ═══ D: Auto-leave on ALREADY_IN_QUEUE ═════════════════════════════

  describe('D: Auto-leave on ALREADY_IN_QUEUE', () => {
    it('D.1 — player in queue for gameType0, joins gameType1: auto-leave + bot match', async () => {
      // Player navigates from coin flip to dice without explicit cancel.
      // join-queue.ts sees ALREADY_IN_QUEUE, auto-leaves, retries.
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await queue.addPlayer(PLAYER, T1, COIN);
      scheduleBotMatch(T1, COIN, deps);

      const result = await simulateJoinQueue(queue, PLAYER, T1, DICE, deps);
      expect(result).toBe('success');

      expect(await queue.isInQueue(PLAYER)).toBe(true);
      const info = await queue.getPlayerQueueInfo(PLAYER);
      expect(info?.gameType).toBe(DICE);

      // T1: the liveness fire targets the queue the player waits in (DICE —
      // the COIN entry was auto-left above).
      await executeBotMatch(T1, DICE, deps);
      expect(commitCount(deps)).toBe(2); // 1 match = 2 notifications
      // Verify gameType is DICE (the one after auto-leave)
      const calls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
      const gameTypes = calls
        .filter((c) => (c[1] as { type?: string })?.type === 'match:commit_required')
        .map((c) => (c[1] as { payload: { gameType: number } }).payload.gameType);
      expect(new Set(gameTypes)).toContain(DICE);
    });

    it('D.2 — player in duel (stale), joins new game: stale-state recovery', async () => {
      // Duel resolved on-chain but DuelResolved event not processed.
      // Player's inDuel flag still true. join-queue.ts clears stale state.
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      // Put player in duel state
      await queue.addPlayer(PLAYER, T1, COIN);
      await queue.addPlayer(PLAYER_B, T1, COIN);
      await queue.tryMatch(T1, COIN);

      const result = await simulateJoinQueue(queue, PLAYER, T1, DICE, deps);
      expect(result).toBe('success');

      // T1: the timeout fires on the queue the player waits in.
      await executeBotMatch(T1, DICE, deps);
      expect(commitCount(deps)).toBe(2); // 1 match = 2 notifications
    });
  });

  // ═══ E: Duel lifecycle timing ══════════════════════════════════════

  describe('E: Duel lifecycle timing', () => {
    it('E.1 — createDuel fails: compensation clears both, human requeued', async () => {
      // When onChainDuelCheck returns true, compensation clears inDuel
      // for both players and re-queues the human.
      const queue = new MatchmakingQueue();

      // Pre-populate: bot first, then human
      await queue.addPlayer(BOT, T1, COIN);
      await queue.addPlayer(PLAYER, T1, COIN);

      const deps = makeDeps({
        matchmaking: queue,
        onChainDuelCheck: async (address: `0x${string}`) =>
          address.toLowerCase() === BOT.toLowerCase(),
      });

      // Use scheduleBotMatch → handleBotAlreadyInQueue → compensation
      scheduleBotMatch(T1, COIN, deps);
      await vi.advanceTimersByTimeAsync(200);

      expect(await queue.isInDuel(PLAYER)).toBe(false);
      expect(await queue.isInDuel(BOT)).toBe(false);
      expect(await queue.isInQueue(PLAYER)).toBe(true);
      // Compensation doesn't send commit notifications
      expect(commitCount(deps)).toBe(0);
    });

    it('E.2 — createDuel succeeds: both in duel, queue empty', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await fullGame(deps, PLAYER, T1, COIN);

      expect(await queue.isInDuel(PLAYER)).toBe(true);
      expect(await queue.isInDuel(BOT)).toBe(true);
      expect(await queue.queueDepth(T1, COIN)).toBe(0);
      // 1 match = 2 notifications
      expect(commitCount(deps)).toBe(2);
    });

    it('E.3 — DuelResolved: clearDuel for both -> both can rejoin', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await fullGame(deps, PLAYER, T1, COIN);
      await resolve(deps, PLAYER, BOT);

      expect((await queue.addPlayer(PLAYER, T1, COIN)).success).toBe(true);
      expect((await queue.addPlayer(BOT, T1, COIN)).success).toBe(true);
    });

    it('E.4 — DuelCancelled: clearDuel for both -> both can rejoin', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await fullGame(deps, PLAYER, T1, COIN);
      await queue.clearDuel(PLAYER);
      await queue.clearDuel(BOT);

      expect((await queue.addPlayer(PLAYER, T1, DICE)).success).toBe(true);
    });

    it('E.5 — VRF timeout: duel cancelled -> player can rejoin and rematch', async () => {
      // VRF callback never arrives. Timeout monitor cancels duel.
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await fullGame(deps, PLAYER, T1, COIN);
      expect(await queue.isInDuel(PLAYER)).toBe(true);

      await queue.clearDuel(PLAYER);
      await queue.clearDuel(BOT);

      await fullGame(deps, PLAYER, T1, COIN);
      // 2 matches = 4 notifications
      expect(commitCount(deps)).toBe(4);
    });
  });

  // ═══ F: Stress / chaos ════════════════════════════════════════════

  describe('F: Stress / chaos', () => {
    it('F.1 — 10 players join same queue: 5 matches, no orphans', async () => {
      const queue = new MatchmakingQueue();
      const players: `0x${string}`[] = [];

      for (let i = 0; i < 10; i++) {
        const addr = `0x${(i + 1).toString(16).padStart(40, '0')}` as `0x${string}`;
        players.push(addr);
        await queue.addPlayer(addr, T1, COIN);
      }

      for (let i = 0; i < 5; i++) {
        const match = await queue.tryMatch(T1, COIN);
        expect(match).not.toBeNull();
      }
      expect(await queue.tryMatch(T1, COIN)).toBeNull();
      expect(await queue.queueDepth(T1, COIN)).toBe(0);

      for (const player of players) {
        expect(await queue.isInDuel(player)).toBe(true);
      }
    });

    it('F.2 — player disconnects without leave, bot timer fires: safe', async () => {
      // No removePlayer called — bot still matches (player entry in queue).
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await queue.addPlayer(PLAYER, T1, COIN);
      scheduleBotMatch(T1, COIN, deps);
      // Player "disconnects" — no cleanup
      await executeBotMatch(T1, COIN, deps); // liveness gate: direct invocation (was timer+delay)

      expect(commitCount(deps)).toBe(2); // 1 match = 2 notifications
    });

    it('F.3 — same player queue:join twice rapidly: no duplicate entries', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await simulateJoinQueue(queue, PLAYER, T1, COIN, deps);
      await simulateJoinQueue(queue, PLAYER, T1, COIN, deps);

      expect(await queue.queueDepth(T1, COIN)).toBe(1);
      expect(await queue.isInQueue(PLAYER)).toBe(true);
    });
  });
});
