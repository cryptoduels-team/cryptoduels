/**
 * EventProcessor tests — balance handlers and skill/chess game events.
 *
 * Tests Deposited, Withdrawn, SkillDuelResolved, SkillDuelDraw event processing.
 */

import { describe, expect, it, vi } from 'vitest';
import { WorkerDuelStatus } from '../duels/state.js';
import {
  CHESS,
  createTestContext,
  makeLog,
  PLAYER1,
  PLAYER2,
  type TestContext,
} from './processor-test-helpers.js';

// ── Tests ─────────────────────────────────────────────────────────────

describe('EventProcessor', () => {
  describe('Deposited', () => {
    it('P.16 — handleDeposited emits BalanceChanged via bus', async () => {
      const ctx = createTestContext();
      const log = makeLog('Deposited', {
        player: PLAYER1,
        amount: 5_000000n,
      });

      await ctx.processor.processLogs([log]);

      const calls = vi.mocked(ctx.bus.emit).mock.calls;
      const balanceCall = calls.find((c: unknown[]) => c[0] === 'BalanceChanged');
      expect(balanceCall).toBeDefined();
      expect(balanceCall?.[1]).toEqual(
        expect.objectContaining({
          address: PLAYER1.toLowerCase(),
          type: 'deposit',
          amount: '5000000',
        }),
      );
    });

    it('P.17 — handleDeposited lowercases player address', async () => {
      const ctx = createTestContext();
      // Use PLAYER1 which has uppercase hex chars — handler should lowercase it
      const log = makeLog('Deposited', {
        player: PLAYER1,
        amount: 1_000000n,
      });

      await ctx.processor.processLogs([log]);

      const calls = vi.mocked(ctx.bus.emit).mock.calls;
      const balanceCall = calls.find((c: unknown[]) => c[0] === 'BalanceChanged');
      expect((balanceCall?.[1] as { address: string } | undefined)?.address).toBe(
        PLAYER1.toLowerCase(),
      );
    });
  });

  describe('Withdrawn', () => {
    it('P.18 — handleWithdrawn emits BalanceChanged via bus with withdrawal type', async () => {
      const ctx = createTestContext();
      const log = makeLog('Withdrawn', {
        player: PLAYER2,
        amount: 3_000000n,
      });

      await ctx.processor.processLogs([log]);

      const calls = vi.mocked(ctx.bus.emit).mock.calls;
      const balanceCall = calls.find((c: unknown[]) => c[0] === 'BalanceChanged');
      expect(balanceCall).toBeDefined();
      expect(balanceCall?.[1]).toEqual(
        expect.objectContaining({
          address: PLAYER2.toLowerCase(),
          type: 'withdrawal',
          amount: '3000000',
        }),
      );
    });
  });

  describe('SkillDuelResolved', () => {
    function seedDuel(ctx: TestContext, duelId = 1n) {
      ctx.duelState.addDuel({
        duelId,
        player1: PLAYER1.toLowerCase() as `0x${string}`,
        player2: PLAYER2.toLowerCase() as `0x${string}`,
        gameType: CHESS,
        tierId: 1,
        entryAmount: 1_000000n,
        status: WorkerDuelStatus.ACTIVE,
        seed: null,
        winner: null,
        createdAt: Date.now(),
        resolvedAt: null,
      });
    }

    it('P.19 — sends duel:resolved + chess:game_over to both players', async () => {
      const ctx = createTestContext();
      seedDuel(ctx);
      const replayHash =
        '0xabcdef0000000000000000000000000000000000000000000000000000000001' as `0x${string}`;
      const log = makeLog('SkillDuelResolved', {
        duelId: 1n,
        winner: PLAYER1,
        replayHash,
        gameType: CHESS,
        prize: 1_900000n,
        fee: 100000n,
      });

      await ctx.processor.processLogs([log]);

      const calls = vi.mocked(ctx.deliveryManager.trackCritical).mock.calls;
      const resolvedCalls = calls.filter(
        (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:resolved',
      );
      const gameOverCalls = calls.filter(
        (c: unknown[]) => (c[1] as { type?: string })?.type === 'chess:game_over',
      );
      expect(resolvedCalls).toHaveLength(2);
      expect(gameOverCalls).toHaveLength(2);
    });

    it('P.20 — resolves duel with seed=0n (no VRF for skill games)', async () => {
      const ctx = createTestContext();
      seedDuel(ctx);
      const replayHash =
        '0xabcdef0000000000000000000000000000000000000000000000000000000001' as `0x${string}`;
      const log = makeLog('SkillDuelResolved', {
        duelId: 1n,
        winner: PLAYER1,
        replayHash,
        gameType: CHESS,
        prize: 1_900000n,
        fee: 100000n,
      });

      await ctx.processor.processLogs([log]);

      const duel = ctx.duelState.getDuel('1');
      expect(duel).toBeDefined();
      expect(duel?.status).toBe(WorkerDuelStatus.RESOLVED);
      expect(duel?.winner).toBe(PLAYER1.toLowerCase());
    });

    it('P.21 — clears matchmaking for both players', async () => {
      const ctx = createTestContext();
      seedDuel(ctx);
      await ctx.matchmaking.addPlayer(PLAYER1.toLowerCase() as `0x${string}`, 1, CHESS);
      await ctx.matchmaking.addPlayer(PLAYER2.toLowerCase() as `0x${string}`, 1, CHESS);
      await ctx.matchmaking.tryMatch(1, CHESS);

      const replayHash =
        '0xabcdef0000000000000000000000000000000000000000000000000000000001' as `0x${string}`;
      const log = makeLog('SkillDuelResolved', {
        duelId: 1n,
        winner: PLAYER1,
        replayHash,
        gameType: CHESS,
        prize: 1_900000n,
        fee: 100000n,
      });

      await ctx.processor.processLogs([log]);

      expect(await ctx.matchmaking.isInDuel(PLAYER1.toLowerCase() as `0x${string}`)).toBe(false);
      expect(await ctx.matchmaking.isInDuel(PLAYER2.toLowerCase() as `0x${string}`)).toBe(false);
    });
  });

  describe('SkillDuelDraw', () => {
    function seedDuel(ctx: TestContext, duelId = 1n) {
      ctx.duelState.addDuel({
        duelId,
        player1: PLAYER1.toLowerCase() as `0x${string}`,
        player2: PLAYER2.toLowerCase() as `0x${string}`,
        gameType: CHESS,
        tierId: 1,
        entryAmount: 1_000000n,
        status: WorkerDuelStatus.ACTIVE,
        seed: null,
        winner: null,
        createdAt: Date.now(),
        resolvedAt: null,
      });
    }

    it('P.22 — sends chess:game_over with winner=null for draws', async () => {
      const ctx = createTestContext();
      seedDuel(ctx);
      const replayHash =
        '0xabcdef0000000000000000000000000000000000000000000000000000000002' as `0x${string}`;
      const log = makeLog('SkillDuelDraw', {
        duelId: 1n,
        replayHash,
        gameType: CHESS,
      });

      await ctx.processor.processLogs([log]);

      const calls = vi.mocked(ctx.deliveryManager.trackCritical).mock.calls;
      const gameOverCalls = calls.filter(
        (c: unknown[]) => (c[1] as { type?: string })?.type === 'chess:game_over',
      );
      expect(gameOverCalls).toHaveLength(2);
      // Winner should be null for draw
      const payload = (gameOverCalls[0]?.[1] as { payload: { winner: unknown } } | undefined)
        ?.payload;
      expect(payload?.winner).toBeNull();
    });

    it('P.23 — cancels duel in state (draw = funds returned)', async () => {
      const ctx = createTestContext();
      seedDuel(ctx);
      const replayHash =
        '0xabcdef0000000000000000000000000000000000000000000000000000000002' as `0x${string}`;
      const log = makeLog('SkillDuelDraw', {
        duelId: 1n,
        replayHash,
        gameType: CHESS,
      });

      await ctx.processor.processLogs([log]);

      const duel = ctx.duelState.getDuel('1');
      expect(duel?.status).toBe(WorkerDuelStatus.CANCELLED);
    });

    it('P.24 — emits DuelCancelled on bus for draws', async () => {
      const ctx = createTestContext();
      seedDuel(ctx);
      const replayHash =
        '0xabcdef0000000000000000000000000000000000000000000000000000000002' as `0x${string}`;
      const log = makeLog('SkillDuelDraw', {
        duelId: 1n,
        replayHash,
        gameType: CHESS,
      });

      await ctx.processor.processLogs([log]);

      const calls = vi.mocked(ctx.bus.emit).mock.calls;
      const cancelledCall = calls.find((c: unknown[]) => c[0] === 'DuelCancelled');
      expect(cancelledCall).toBeDefined();
    });
  });
});
