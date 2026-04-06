/**
 * ADVERSARIAL matchmaking tests — Part 1: State leaks, cross-game, timers.
 *
 * These tests simulate the EXACT sequences that broke production.
 * Groups A (state leak), B (cross-game contamination), C (pendingTimers).
 *
 * Uses REAL MatchmakingQueue (in-memory). Only external deps are mocked.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  scheduleBotMatch,
  cancelBotMatch,
  cancelAllBotTimers,
  resetBotRecoveryState,
} from './bot.js';
import { MatchmakingQueue } from './queue.js';
import type { BotDeps } from './bot.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { GameType as GT } from '@cryptoduels/shared/src/types/duel.js';

// ── Constants ──────────────────────────────────────────────────────────

const BOT = '0xb070000000000000000000000000000000000dead' as `0x${string}`;
const PLAYER = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
const PLAYER_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`;
const VAULT = '0xvau17000000000000000000000000000000000dead' as `0x${string}`;
const BOT_DELAY = 5_000;

const T1 = 1;
const COIN: GameType = GT.COIN_FLIP;
const DICE: GameType = GT.DICE;
const CHESS: GameType = GT.CHESS;

// ── Helpers ────────────────────────────────────────────────────────────

function makeDeps(overrides?: Partial<BotDeps>): BotDeps {
  const queue = overrides?.matchmaking ?? new MatchmakingQueue();
  return {
    matchmaking: queue,
    duelCreator: { createDuel: vi.fn().mockResolvedValue(undefined) } as any,
    sessions: {
      notifyPlayers: vi.fn(),
      notifyPlayer: vi.fn().mockReturnValue(true),
    } as any,
    publicClient: {
      readContract: vi.fn().mockImplementation(({ functionName }: any) => {
        if (functionName === 'balances') return Promise.resolve(100_000000n);
        if (functionName === 'inDuel') return Promise.resolve(false);
        return Promise.resolve(0n);
      }),
    } as any,
    config: {
      botEnabled: true,
      botAddress: BOT,
      botMatchDelayMs: BOT_DELAY,
      vaultAddress: VAULT,
      botPrivateKey: '',
      chainId: 202601,
      roninRpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
      ...overrides?.config,
    } as any,
    ...overrides,
  };
}

async function fullGame(
  deps: BotDeps, player: `0x${string}`, tierId: number, gameType: GameType,
): Promise<void> {
  await deps.matchmaking.addPlayer(player, tierId, gameType);
  scheduleBotMatch(tierId, gameType, deps);
  await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
}

async function resolve(
  deps: BotDeps, p1: `0x${string}`, p2: `0x${string}`,
): Promise<void> {
  await deps.matchmaking.clearDuel(p1);
  await deps.matchmaking.clearDuel(p2);
}

/** Simulate doJoinQueue auto-leave + stale-state recovery logic. */
async function simulateJoinQueue(
  queue: MatchmakingQueue, address: `0x${string}`,
  tierId: number, gameType: GameType, deps: BotDeps,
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
  beforeEach(() => { vi.useFakeTimers(); resetBotRecoveryState(); });
  afterEach(() => { cancelAllBotTimers(); vi.useRealTimers(); });

  // ═══ A: State leak between consecutive games ═══════════════════════

  describe('A: State leak between consecutive games', () => {
    it('A.1 — full cycle with async clearDuel: join->match->resolve->rejoin->match', async () => {
      // Production: clearDuel happens via event poller with variable delay.
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await fullGame(deps, PLAYER, T1, COIN);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();

      // Simulate async clearDuel with 500ms delay (event poller lag)
      setTimeout(async () => {
        await queue.clearDuel(PLAYER);
        await queue.clearDuel(BOT);
      }, 500);
      await vi.advanceTimersByTimeAsync(600);

      await fullGame(deps, PLAYER, T1, COIN);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
    });

    it('A.2 — play-again before clearDuel(bot): bot retries after stale inDuel', async () => {
      // THE #1 PRODUCTION BUG: Player clicks play-again immediately.
      // Bot's clearDuel hasn't run yet. Bot timer fires, sees isInDuel=true,
      // schedules 3s retry. clearDuel(bot) runs during retry window.
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await fullGame(deps, PLAYER, T1, COIN);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();

      await queue.clearDuel(PLAYER); // bot NOT cleared yet

      await queue.addPlayer(PLAYER, T1, COIN);
      scheduleBotMatch(T1, COIN, deps);
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100); // bot sees isInDuel=true

      await queue.clearDuel(BOT); // event poller finally clears bot
      await vi.advanceTimersByTimeAsync(5_000); // retry fires

      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
    });

    it('A.3 — 5 consecutive games with clearDuel delay on each', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      for (let i = 0; i < 5; i++) {
        await fullGame(deps, PLAYER, T1, COIN);
        await queue.clearDuel(PLAYER);
        setTimeout(async () => await queue.clearDuel(BOT), 200);
        await vi.advanceTimersByTimeAsync(300);
      }
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(5);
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
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);

      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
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
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);

      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(PLAYER, BOT, CHESS, T1);
    });

    it('B.2 — join chess without cancel (auto-leave clears old queue)', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await queue.addPlayer(PLAYER, T1, COIN);
      scheduleBotMatch(T1, COIN, deps);

      const result = await simulateJoinQueue(queue, PLAYER, T1, CHESS, deps);
      expect(result).toBe('success');
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);

      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(PLAYER, BOT, CHESS, T1);
      expect(await queue.queueDepth(T1, COIN)).toBe(0);
    });

    it('B.3 — matched by human before bot timer: bot fires into empty queue', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await queue.addPlayer(PLAYER, T1, COIN);
      await queue.addPlayer(PLAYER_B, T1, COIN);
      scheduleBotMatch(T1, COIN, deps);

      await queue.tryMatch(T1, COIN);
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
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

      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    it('C.2 — two scheduleBotMatch same key: only one timer fires', async () => {
      const deps = makeDeps();
      await deps.matchmaking.addPlayer(PLAYER, T1, COIN);
      scheduleBotMatch(T1, COIN, deps);
      scheduleBotMatch(T1, COIN, deps);

      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
    });

    it('C.3 — timer self-deletes then scheduleBotMatch again: new timer works', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await fullGame(deps, PLAYER, T1, COIN);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
      await resolve(deps, PLAYER, BOT);

      await queue.addPlayer(PLAYER, T1, COIN);
      scheduleBotMatch(T1, COIN, deps);
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
    });

    it('C.4 — cancelBotMatch for nonexistent key: no-op, no crash', () => {
      expect(() => cancelBotMatch(99, 99 as GameType)).not.toThrow();
    });
  });
});
