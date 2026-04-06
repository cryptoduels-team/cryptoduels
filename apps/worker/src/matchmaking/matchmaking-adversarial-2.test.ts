/**
 * ADVERSARIAL matchmaking tests — Part 2: Handler logic, lifecycle, stress.
 *
 * Groups D (auto-leave/stale-state), E (duel lifecycle timing), F (stress/chaos).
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

describe('Adversarial Matchmaking (Part 2)', () => {
  beforeEach(() => { vi.useFakeTimers(); resetBotRecoveryState(); });
  afterEach(() => { cancelAllBotTimers(); vi.useRealTimers(); });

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

      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(PLAYER, BOT, DICE, T1);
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

      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
    });
  });

  // ═══ E: Duel lifecycle timing ══════════════════════════════════════

  describe('E: Duel lifecycle timing', () => {
    it('E.1 — createDuel fails: compensation clears both, human requeued', async () => {
      // When createDuel throws, compensateFailedDuel clears inDuel
      // for both players and re-queues the human.
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });
      (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>)
        .mockRejectedValueOnce(new Error('tx reverted'));

      await fullGame(deps, PLAYER, T1, COIN);

      expect(await queue.isInDuel(PLAYER)).toBe(false);
      expect(await queue.isInDuel(BOT)).toBe(false);
      expect(await queue.isInQueue(PLAYER)).toBe(true);
      expect(deps.sessions.notifyPlayers).toHaveBeenCalled();
    });

    it('E.2 — createDuel succeeds: both in duel, queue empty', async () => {
      const queue = new MatchmakingQueue();
      const deps = makeDeps({ matchmaking: queue });

      await fullGame(deps, PLAYER, T1, COIN);

      expect(await queue.isInDuel(PLAYER)).toBe(true);
      expect(await queue.isInDuel(BOT)).toBe(true);
      expect(await queue.queueDepth(T1, COIN)).toBe(0);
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
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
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
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);

      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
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
