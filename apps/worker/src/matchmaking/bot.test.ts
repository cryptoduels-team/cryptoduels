/**
 * Bot matchmaking TDD tests — RED phase.
 *
 * Tests the DESIRED behavior of the bot matchmaking system.
 * Group 2 tests (Play Again flow) expose the critical bug:
 * after game 1 resolves, bot stays inDuel in memory → bot timer
 * for game 2 sees isInDuel=true → skips with no retry → bot dead forever.
 *
 * Uses REAL MatchmakingQueue (in-memory, well-tested). Only external
 * deps are mocked: duelCreator, sessions, publicClient, config.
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

const BOT_ADDRESS = '0xb070000000000000000000000000000000000dead' as `0x${string}`;
const PLAYER1 = '0x1111111111111111111111111111111111111111' as `0x${string}`;
const PLAYER2 = '0x2222222222222222222222222222222222222222' as `0x${string}`;
const VAULT_ADDRESS = '0xvau17000000000000000000000000000000000dead' as `0x${string}`;
const BOT_DELAY_MS = 5_000;

// Tier 1 = Nano = 1 USDC (1_000000n)
const TIER_1 = 1;
const COIN_FLIP: GameType = GT.COIN_FLIP;
const CHESS: GameType = GT.CHESS;

// ── Mock factory ───────────────────────────────────────────────────────

function createMockDeps(overrides?: Partial<BotDeps>): BotDeps {
  const queue = overrides?.matchmaking ?? new MatchmakingQueue();
  return {
    matchmaking: queue,
    duelCreator: {
      createDuel: vi.fn().mockResolvedValue(undefined),
    } as any,
    sessions: {
      notifyPlayers: vi.fn(),
      notifyPlayer: vi.fn().mockReturnValue(true),
    } as any,
    publicClient: {
      readContract: vi.fn().mockImplementation(({ functionName }: { functionName: string }) => {
        if (functionName === 'balances') return Promise.resolve(100_000000n); // 100 USDC
        if (functionName === 'inDuel') return Promise.resolve(false); // not inDuel on-chain
        return Promise.resolve(0n);
      }),
    } as any,
    config: {
      botEnabled: true,
      botAddress: BOT_ADDRESS,
      botMatchDelayMs: BOT_DELAY_MS,
      vaultAddress: VAULT_ADDRESS,
      botPrivateKey: '',
      chainId: 202601,
      roninRpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
      ...overrides?.config,
    } as any,
    ...overrides,
  };
}

/**
 * Helper: simulate a full game cycle (player joins → bot matches → duel created).
 * Returns the match result addresses for verification.
 */
async function simulateFullGame(
  deps: BotDeps,
  playerAddress: `0x${string}`,
  tierId: number,
  gameType: GameType,
): Promise<{ player1: `0x${string}`; player2: `0x${string}` } | null> {
  // 1. Player joins queue
  const addResult = await deps.matchmaking.addPlayer(playerAddress, tierId, gameType);
  if (!addResult.success) return null;

  // 2. Schedule bot
  scheduleBotMatch(tierId, gameType, deps);

  // 3. Advance timers to fire bot join
  await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

  // 4. Bot should have joined and matched internally (botJoinQueue calls tryMatch)
  // Check that createDuel was called → means match happened
  const createDuelMock = deps.duelCreator.createDuel as ReturnType<typeof vi.fn>;
  const lastCall = createDuelMock.mock.calls[createDuelMock.mock.calls.length - 1];

  if (!lastCall) return null;
  return { player1: lastCall[0], player2: lastCall[1] };
}

/**
 * Helper: simulate duel resolution (clear both players from inDuel state).
 */
async function simulateDuelResolution(
  deps: BotDeps,
  player1: `0x${string}`,
  player2: `0x${string}`,
): Promise<void> {
  await deps.matchmaking.clearDuel(player1);
  await deps.matchmaking.clearDuel(player2);
}

// ── Test suite ─────────────────────────────────────────────────────────

describe('Bot Matchmaking', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetBotRecoveryState();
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

      // Before delay: no match yet
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS - 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();

      // After delay: bot fires and matches
      await vi.advanceTimersByTimeAsync(200);
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(
        PLAYER1,
        BOT_ADDRESS,
        COIN_FLIP,
        TIER_1,
      );
    });

    it('1.2 — bot does not match if queue is empty when timer fires', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Player leaves before timer fires
      await deps.matchmaking.removePlayer(PLAYER1);

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    it('1.3 — bot does not match if bot is disabled', async () => {
      const deps = createMockDeps({
        config: { botEnabled: false } as any,
      });

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    it('1.4 — scheduleBotMatch is idempotent (same key = no duplicate timer)', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      // Schedule twice for the same queue key
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // Bot should only join once → createDuel called once
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
    });

    it('1.5 — cancelBotMatch clears pending timer', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Cancel before timer fires
      cancelBotMatch(TIER_1, COIN_FLIP);

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    it('1.6 — cancelAllBotTimers clears all timers', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);
      scheduleBotMatch(TIER_1, CHESS, deps);

      cancelAllBotTimers();

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });
  });

  // ── Group 2: Play Again flow (THE BUG) ────────────────────────────

  describe('Group 2: Play Again flow', () => {
    it('2.1 — game resolves, player rejoins immediately, bot matches again', async () => {
      const deps = createMockDeps();

      // Game 1: player joins → bot matches
      const match1 = await simulateFullGame(deps, PLAYER1, TIER_1, COIN_FLIP);
      expect(match1).not.toBeNull();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();

      // Duel resolves: both players cleared from inDuel
      await simulateDuelResolution(deps, PLAYER1, BOT_ADDRESS);

      // Game 2: player rejoins immediately
      const match2 = await simulateFullGame(deps, PLAYER1, TIER_1, COIN_FLIP);
      expect(match2).not.toBeNull();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
    });

    it('2.2 — retries when bot inDuel is stale (event lag) — RED: fails with current code', async () => {
      // This test describes the DESIRED behavior after the fix.
      // Currently botJoinQueue returns early on isInDuel=true with no retry.
      // The bug: after game 1, timer self-deletes from pendingTimers before calling
      // botJoinQueue. If botJoinQueue sees isInDuel=true (event lag), it skips.
      // No timer exists anymore → no retry path → bot dead forever for game 2.
      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      // Game 1: player joins → bot matches → both marked inDuel
      const match1 = await simulateFullGame(deps, PLAYER1, TIER_1, COIN_FLIP);
      expect(match1).not.toBeNull();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();

      // Duel resolves for PLAYER only — bot clearDuel has NOT happened yet (event lag)
      await queue.clearDuel(PLAYER1);
      // NOTE: NOT clearing bot's inDuel — simulating event listener lag

      // Player rejoins immediately for game 2
      const addResult = await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      expect(addResult.success).toBe(true);

      // Schedule bot for game 2
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Fire the bot timer
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // Bot sees isInDuel=true (stale) → with current code, bot skips and never retries
      // DESIRED: bot should retry after a delay

      // Simulate: event listener finally clears bot's inDuel
      await queue.clearDuel(BOT_ADDRESS);

      // Give time for any retry mechanism to fire
      await vi.advanceTimersByTimeAsync(10_000);

      // DESIRED: bot should have matched for game 2
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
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

      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(3);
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

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // Bot should NOT have joined
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();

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

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(
        PLAYER1,
        BOT_ADDRESS,
        COIN_FLIP,
        TIER_1,
      );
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

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      expect(deps.duelCreator.createDuel).toHaveBeenCalledOnce();
      expect(deps.duelCreator.createDuel).toHaveBeenCalledWith(
        PLAYER1,
        BOT_ADDRESS,
        CHESS,
        TIER_1,
      );
    });

    it('3.4 — player cancels but bot timer already fired (race)', async () => {
      const deps = createMockDeps();

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Fire the bot timer
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // By the time we try to cancel, the timer already fired.
      // But if the player left the queue before botJoinQueue ran its depth check,
      // the bot should see depth=0 and skip. Let's test that scenario:
      const deps2 = createMockDeps();
      await deps2.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps2);

      // Player leaves right before timer fires
      await deps2.matchmaking.removePlayer(PLAYER1);

      // Now fire the timer — bot checks queue depth = 0, skips
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);
      expect(deps2.duelCreator.createDuel).not.toHaveBeenCalled();
    });
  });

  // ── Group 5: S13 — Compensation reschedules bot for human ─────────

  describe('Group 5: S13 — Compensation reschedules bot for human', () => {
    it('5.1 — compensateFailedDuel re-queues human and schedules bot match', async () => {
      const queue = new MatchmakingQueue();
      const deps = createMockDeps({ matchmaking: queue });

      // Player joins queue
      await queue.addPlayer(PLAYER1, TIER_1, COIN_FLIP);

      // Schedule bot
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Fire bot timer — bot joins, matches, and calls createDuel
      // Make createDuel FAIL so compensation runs
      (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('tx reverted'),
      );
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // After compensation: human should be back in queue
      expect(await queue.isInQueue(PLAYER1)).toBe(true);

      // A new bot timer should have been scheduled for the same queue
      // Advance past bot delay to fire it
      // Reset createDuel to succeed this time
      (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockResolvedValueOnce(undefined);
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // Bot should have re-matched with the human
      expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
    });
  });

  // ── Group 4: Edge cases ───────────────────────────────────────────

  describe('Group 4: Edge cases', () => {
    it('4.1 — bot address not configured → scheduleBotMatch does nothing', async () => {
      const deps = createMockDeps({
        config: { botEnabled: true, botAddress: '' } as any,
      });

      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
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

      // No bot involvement
      expect(deps.duelCreator.createDuel).not.toHaveBeenCalled();
    });

    it('4.4 — bot already in queue → botJoinQueue skips', async () => {
      const deps = createMockDeps();

      // Pre-add bot to the queue manually
      await deps.matchmaking.addPlayer(BOT_ADDRESS, TIER_1, COIN_FLIP);

      // Now a player joins and schedules bot
      await deps.matchmaking.addPlayer(PLAYER1, TIER_1, COIN_FLIP);
      scheduleBotMatch(TIER_1, COIN_FLIP, deps);

      // Bot timer fires but bot is already in queue → skip
      // However, tryMatch should have already matched them if both are in queue
      // The key: scheduleBotMatch checks isInQueue first
      await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

      // The bot was already in queue, so botJoinQueue should skip
      // But PLAYER1 + BOT_ADDRESS were both in queue, tryMatch would pair them
      // The point is: botJoinQueue won't add bot AGAIN (no duplicate)
      const depth = await deps.matchmaking.queueDepth(TIER_1, COIN_FLIP);
      // Either they matched or bot skipped — either way, no error
      expect(depth).toBeLessThanOrEqual(2);
    });
  });
});
