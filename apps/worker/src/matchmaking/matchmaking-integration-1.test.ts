/**
 * Matchmaking integration tests — Part 1.
 *
 * Groups 1-3: Queue lifecycle, Consecutive duels / Play Again, Cancel edge cases.
 * Uses REAL MatchmakingQueue (in-memory). Only external deps are mocked.
 *
 * TDD RED phase — some tests describe DESIRED behavior that may not
 * be implemented yet. Failing tests = bugs to fix.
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

const PLAYER_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
const PLAYER_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`;
const BOT = '0xb070000000000000000000000000000000000dead' as `0x${string}`;
const VAULT = '0xvau17000000000000000000000000000000000dead' as `0x${string}`;
const BOT_DELAY = 5_000;

const TIER_1 = 1; // Nano = 1 USDC
const TIER_2 = 2; // Micro = 5 USDC
const COIN_FLIP: GameType = GT.COIN_FLIP;
const DICE: GameType = GT.DICE;
const CHESS: GameType = GT.CHESS;

// ── Helpers ────────────────────────────────────────────────────────────

function createDeps(overrides?: Partial<BotDeps>): BotDeps {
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

/** Full cycle: player joins -> bot timer fires -> duel created. */
async function runFullGame(
  deps: BotDeps,
  player: `0x${string}`,
  tierId: number,
  gameType: GameType,
): Promise<void> {
  await deps.matchmaking.addPlayer(player, tierId, gameType);
  scheduleBotMatch(tierId, gameType, deps);
  await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
}

/** Simulate duel resolution clearing both players. */
async function resolveDuel(
  deps: BotDeps,
  p1: `0x${string}`,
  p2: `0x${string}`,
): Promise<void> {
  await deps.matchmaking.clearDuel(p1);
  await deps.matchmaking.clearDuel(p2);
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('Matchmaking Integration', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
  });

  // ── Group 1: Queue lifecycle ────────────────────────────────────────

  describe('Group 1: Queue lifecycle', () => {
    it('1.1 — player joins queue, position is 1', async () => {
      const queue = new MatchmakingQueue();
      const result = await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      expect(result.success).toBe(true);
      if (result.success) expect(result.position).toBe(1);
    });

    it('1.2 — player joins and cancels, queue is empty', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      await queue.removePlayer(PLAYER_A);
      expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(0);
      expect(await queue.isInQueue(PLAYER_A)).toBe(false);
    });

    it('1.3 — player joins, cancels, rejoins — clean state, new bot timer', async () => {
      const deps = createDeps();
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await deps.matchmaking.removePlayer(PLAYER_A);
      cancelBotMatch(TIER_1, COIN_FLIP);

      const result = await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      expect(result.success).toBe(true);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
    });

    it('1.4 — player joins game A, cancels, joins game B — no cross-contamination', async () => {
      const deps = createDeps();
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await deps.matchmaking.removePlayer(PLAYER_A);
      cancelBotMatch(TIER_1, COIN_FLIP);

      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, DICE);
      scheduleBotMatch(TIER_1, DICE, deps);

      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(
        PLAYER_A, BOT, DICE, TIER_1,
      );
      expect(await deps.matchmaking.queueDepth(TIER_1, COIN_FLIP)).toBe(0);
    });

    it('1.5 — player joins while already in queue — ALREADY_IN_QUEUE', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      const result = await queue.addPlayer(PLAYER_A, TIER_2, DICE);
      expect(result.success).toBe(false);
      if (!result.success) expect(result.errorCode).toBe('ALREADY_IN_QUEUE');
    });

    it('1.6 — player joins while in duel — ALREADY_IN_DUEL', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);
      await queue.tryMatch(TIER_1, COIN_FLIP);

      const result = await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      expect(result.success).toBe(false);
      if (!result.success) expect(result.errorCode).toBe('ALREADY_IN_DUEL');
    });

    it('1.7 — two players join same queue — tryMatch pairs them', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);
      const match = await queue.tryMatch(TIER_1, COIN_FLIP);
      expect(match).not.toBeNull();
      expect(match!.player1).toBe(PLAYER_A);
      expect(match!.player2).toBe(PLAYER_B);
    });

    it('1.8 — player joins, bot matches, duel created — full happy path', async () => {
      const deps = createDeps();
      await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(
        PLAYER_A, BOT, COIN_FLIP, TIER_1,
      );
    });
  });

  // ── Group 2: Consecutive duels / Play Again ─────────────────────────

  describe('Group 2: Consecutive duels / Play Again', () => {
    it('2.1 — game resolves, player rejoins — bot matches again', async () => {
      const deps = createDeps();
      await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();

      await resolveDuel(deps, PLAYER_A, BOT);
      await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
    });

    it('2.2 — 3 consecutive games — all match successfully', async () => {
      const deps = createDeps();
      for (let i = 0; i < 3; i++) {
        await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
        await resolveDuel(deps, PLAYER_A, BOT);
      }
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(3);
    });

    it('2.3 — rapid play-again: clearDuel not yet called, bot retries after 3s', async () => {
      const queue = new MatchmakingQueue();
      const deps = createDeps({ matchmaking: queue });

      // Game 1
      await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();

      // Resolve only PLAYER_A — bot clearDuel lags
      await queue.clearDuel(PLAYER_A);

      // Player rejoins for game 2
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);

      // Bot sees isInDuel=true, should schedule retry
      // Now clear bot's inDuel (simulating event arriving)
      await queue.clearDuel(BOT);
      await vi.advanceTimersByTimeAsync(10_000);

      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
    });

    it('2.4 — play-again with different game type — no cross-contamination', async () => {
      const deps = createDeps();
      await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
      await resolveDuel(deps, PLAYER_A, BOT);

      await runFullGame(deps, PLAYER_A, TIER_1, DICE);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
      expect(deps.duelCreator.createDuel).toHaveBeenLastCalledWith(
        PLAYER_A, BOT, DICE, TIER_1,
      );
    });

    it('2.5 — play-again after cancel — clean rejoin', async () => {
      const deps = createDeps();
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await deps.matchmaking.removePlayer(PLAYER_A);
      cancelBotMatch(TIER_1, COIN_FLIP);

      await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
    });

    it('2.6 — 5 rapid consecutive games — stress test', async () => {
      const deps = createDeps();
      for (let i = 0; i < 5; i++) {
        await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);
        await resolveDuel(deps, PLAYER_A, BOT);
      }
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(5);
    });
  });

  // ── Group 3: Cancel edge cases ──────────────────────────────────────

  describe('Group 3: Cancel edge cases', () => {
    it('3.1 — cancel while bot timer is pending — timer cleared', async () => {
      const deps = createDeps();
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await deps.matchmaking.removePlayer(PLAYER_A);
      cancelBotMatch(TIER_1, COIN_FLIP);

      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
      expect(await deps.matchmaking.queueDepth(TIER_1, COIN_FLIP)).toBe(0);
    });

    it('3.2 — cancel after bot timer fired but before match — bot sees depth=0', async () => {
      const deps = createDeps();
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Player leaves before timer fires
      await deps.matchmaking.removePlayer(PLAYER_A);
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);

      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    it('3.3 — cancel and immediately rejoin (auto-leave race)', async () => {
      const deps = createDeps();
      // Simulate server-side auto-leave: old queue cleared, new join
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      cancelBotMatch(TIER_1, COIN_FLIP);
      await deps.matchmaking.removePlayer(PLAYER_A);

      // Immediate rejoin
      const result = await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      expect(result.success).toBe(true);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
    });

    it('3.4 — cancel while duel is being created — compensation runs', async () => {
      const deps = createDeps();
      (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>)
        .mockRejectedValueOnce(new Error('tx reverted'));

      await runFullGame(deps, PLAYER_A, TIER_1, COIN_FLIP);

      // After compensation, player should be re-queued or at least not stuck in duel
      const inDuel = await deps.matchmaking.isInDuel(PLAYER_A);
      const inQueue = await deps.matchmaking.isInQueue(PLAYER_A);
      // Player should be either re-queued or cleared — not stuck
      expect(inDuel).toBe(false);
    });

    it('3.5 — disconnect without cancel — player stays in queue', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      // No removePlayer called — simulating disconnect without cleanup
      expect(await queue.isInQueue(PLAYER_A)).toBe(true);
      expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(1);
    });
  });
});
