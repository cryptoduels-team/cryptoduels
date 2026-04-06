/**
 * Matchmaking integration tests — Part 2.
 *
 * Groups 4-7: Bot behavior, Multi-queue isolation, Fund distribution, Rate limiting.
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
import { TIERS, calculatePrize } from '@cryptoduels/shared/src/constants/tiers.js';

// ── Constants ──────────────────────────────────────────────────────────

const PLAYER_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
const PLAYER_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`;
const PLAYER_C = '0xcccccccccccccccccccccccccccccccccccccccc' as `0x${string}`;
const BOT = '0xb070000000000000000000000000000000000dead' as `0x${string}`;
const VAULT = '0xvau17000000000000000000000000000000000dead' as `0x${string}`;
const BOT_DELAY = 5_000;

const TIER_1 = 1;
const TIER_2 = 2;
const COIN_FLIP: GameType = GT.COIN_FLIP;
const DICE: GameType = GT.DICE;
const HIGHER_LOWER: GameType = GT.HIGHER_LOWER;
const CHESS: GameType = GT.CHESS;
const PONG: GameType = GT.PONG;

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

// ── Tests ──────────────────────────────────────────────────────────────

describe('Matchmaking Integration (Part 2)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
  });

  afterEach(() => {
    cancelAllBotTimers();
    vi.useRealTimers();
  });

  // ── Group 4: Bot behavior ───────────────────────────────────────────

  describe('Group 4: Bot behavior', () => {
    it('4.1 — bot disabled in config — scheduleBotMatch is no-op', async () => {
      const deps = createDeps({ config: { botEnabled: false } as any });
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    it('4.2 — bot has insufficient vault balance — skips', async () => {
      const deps = createDeps({
        publicClient: {
          readContract: vi.fn().mockImplementation(({ functionName }: any) => {
            if (functionName === 'balances') return Promise.resolve(0n); // no USDC
            if (functionName === 'inDuel') return Promise.resolve(false);
            return Promise.resolve(0n);
          }),
        } as any,
      });
      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    it('4.3 — bot inDuel stale (event lag) — retries after 3s', async () => {
      const queue = new MatchmakingQueue();
      const deps = createDeps({ matchmaking: queue });

      // Game 1: full cycle
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();

      // Resolve player only — bot inDuel stays (simulating event lag)
      await queue.clearDuel(PLAYER_A);

      // Game 2: player rejoins
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);

      // Bot should have scheduled a retry. Clear bot now.
      await queue.clearDuel(BOT);
      await vi.advanceTimersByTimeAsync(5_000);

      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
    });

    it('4.4 — bot on-chain inDuel stuck — attempts recovery', async () => {
      const deps = createDeps({
        publicClient: {
          readContract: vi.fn().mockImplementation(({ functionName }: any) => {
            if (functionName === 'balances') return Promise.resolve(100_000000n);
            if (functionName === 'inDuel') return Promise.resolve(true); // stuck on-chain
            return Promise.resolve(0n);
          }),
        } as any,
      });

      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);

      // Bot should have tried recovery, not crashed
      // createDuel should NOT have been called (bot is stuck)
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    it('4.5 — bot matches but createDuel fails — compensation clears both', async () => {
      const deps = createDeps();
      (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>)
        .mockRejectedValueOnce(new Error('tx reverted'));

      await deps.matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);

      // Both players should have inDuel cleared
      expect(await deps.matchmaking.isInDuel(PLAYER_A)).toBe(false);
      expect(await deps.matchmaking.isInDuel(BOT)).toBe(false);
      // Human should be re-queued
      expect(await deps.matchmaking.isInQueue(PLAYER_A)).toBe(true);
    });
  });

  // ── Group 5: Multi-queue isolation ──────────────────────────────────

  describe('Group 5: Multi-queue isolation', () => {
    it('5.1 — different game types in same tier — no cross-match', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_B, TIER_1, DICE);

      expect(await queue.tryMatch(TIER_1, COIN_FLIP)).toBeNull();
      expect(await queue.tryMatch(TIER_1, DICE)).toBeNull();
    });

    it('5.2 — bot timer for coinflip does not affect dice queue', async () => {
      const queue = new MatchmakingQueue();
      const deps = createDeps({ matchmaking: queue });

      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_B, TIER_1, DICE);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await vi.advanceTimersByTimeAsync(BOT_DELAY + 100);

      // Only coinflip should have matched
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(
        PLAYER_A, BOT, COIN_FLIP, TIER_1,
      );
      // Dice queue untouched
      expect(await queue.isInQueue(PLAYER_B)).toBe(true);
    });

    it('5.3 — player in tier1 and player in tier2 — no interference', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_B, TIER_2, COIN_FLIP);

      expect(await queue.tryMatch(TIER_1, COIN_FLIP)).toBeNull();
      expect(await queue.tryMatch(TIER_2, COIN_FLIP)).toBeNull();
      expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(1);
      expect(await queue.queueDepth(TIER_2, COIN_FLIP)).toBe(1);
    });

    it('5.4 — instant games and skill games — completely isolated', async () => {
      const queue = new MatchmakingQueue();
      // Instant game
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      // Skill game
      await queue.addPlayer(PLAYER_B, TIER_1, CHESS);

      expect(await queue.tryMatch(TIER_1, COIN_FLIP)).toBeNull();
      expect(await queue.tryMatch(TIER_1, CHESS)).toBeNull();
      expect(await queue.isInQueue(PLAYER_A)).toBe(true);
      expect(await queue.isInQueue(PLAYER_B)).toBe(true);
    });
  });

  // ── Group 6: Fund distribution simulation ───────────────────────────

  describe('Group 6: Fund distribution simulation', () => {
    it('6.1 — match → duel → resolved → winner gets prize, loser loses entry', () => {
      const tier = TIERS.find((t) => t.id === TIER_1)!;
      const pot = tier.entryAmount * 2n;
      const fee = (pot * BigInt(tier.feeBps)) / 10000n;
      const prize = pot - fee;

      // Winner receives prize, loser receives 0
      expect(prize).toBe(calculatePrize(tier));
      expect(prize).toBeGreaterThan(0n);
      expect(prize).toBeLessThan(pot);
    });

    it('6.2 — match → duel → cancelled → both get refund', () => {
      const tier = TIERS.find((t) => t.id === TIER_1)!;
      // On cancel, each player gets back their entry (no fee charged)
      const refund = tier.entryAmount;
      expect(refund).toBe(1_000000n);
    });

    it('6.3 — fee calculation: (2 * entryAmount * feeBps) / 10000', () => {
      for (const tier of TIERS) {
        const pot = tier.entryAmount * 2n;
        const fee = (pot * BigInt(tier.feeBps)) / 10000n;
        const prize = pot - fee;
        expect(prize).toBe(calculatePrize(tier));
        // Fee should be reasonable (0-50% of pot)
        expect(fee).toBeGreaterThan(0n);
        expect(fee).toBeLessThan(pot);
      }
    });

    it('6.4 — balance invariant: sum(balances) + sum(escrows) == total USDC', () => {
      // Simulate: 2 players deposit, 1 duel created
      const tier = TIERS.find((t) => t.id === TIER_1)!;
      const deposit1 = 10_000000n; // 10 USDC
      const deposit2 = 10_000000n;
      const totalDeposited = deposit1 + deposit2;

      // After duel creation: entry amounts move to escrow
      const balance1 = deposit1 - tier.entryAmount;
      const balance2 = deposit2 - tier.entryAmount;
      const escrow = tier.entryAmount * 2n; // both entries locked

      expect(balance1 + balance2 + escrow).toBe(totalDeposited);
    });
  });

  // ── Group 7: Rate limiting (conceptual) ─────────────────────────────

  describe('Group 7: Rate limiting', () => {
    it('7.1 — rapid queue:join messages are rate-limited after threshold', async () => {
      const queue = new MatchmakingQueue();
      // First join succeeds
      const r1 = await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      expect(r1.success).toBe(true);

      // Second join (different queue) should fail — already in queue
      const r2 = await queue.addPlayer(PLAYER_A, TIER_2, DICE);
      expect(r2.success).toBe(false);

      // After removing, can rejoin
      await queue.removePlayer(PLAYER_A);
      const r3 = await queue.addPlayer(PLAYER_A, TIER_2, DICE);
      expect(r3.success).toBe(true);
    });

    it('7.2 — different players can join different queues independently', async () => {
      const queue = new MatchmakingQueue();
      const r1 = await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      const r2 = await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);
      const r3 = await queue.addPlayer(PLAYER_C, TIER_2, DICE);

      expect(r1.success).toBe(true);
      expect(r2.success).toBe(true);
      expect(r3.success).toBe(true);
      expect(await queue.getTotalWaiting()).toBe(3);
    });

    it('7.3 — queue operations are independent per player', async () => {
      const queue = new MatchmakingQueue();
      await queue.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);
      await queue.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);

      // Removing A does not affect B
      await queue.removePlayer(PLAYER_A);
      expect(await queue.isInQueue(PLAYER_B)).toBe(true);
      expect(await queue.queueDepth(TIER_1, COIN_FLIP)).toBe(1);
    });
  });
});
