/**
 * EventProcessor tests — TDD for on-chain event handling.
 *
 * Tests DuelCreated, DuelResolved, DuelCancelled event processing.
 * Uses REAL DuelStateManager and MatchmakingQueue. Mocks sessions,
 * deliveryManager, publicClient, and bus.
 */

import { describe, expect, it, vi } from 'vitest';
import { WorkerDuelStatus } from '../duels/state.js';
import {
  COIN_FLIP,
  createTestContext,
  makeLog,
  PLAYER1,
  PLAYER2,
  type TestContext,
  TX_HASH,
} from './processor-test-helpers.js';

// ── Tests ─────────────────────────────────────────────────────────────

describe('EventProcessor', () => {
  describe('DuelCreated', () => {
    it('P.1 — registers duel in duelState', async () => {
      const ctx = createTestContext();
      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
      });

      await ctx.processor.processLogs([log]);

      const duel = ctx.duelState.getDuel('1');
      expect(duel).toBeDefined();
      expect(duel!.player1).toBe(PLAYER1.toLowerCase());
      expect(duel!.player2).toBe(PLAYER2.toLowerCase());
      expect(duel!.status).toBe(WorkerDuelStatus.ACTIVE);
    });

    it('P.2 — sends match:found to BOTH players via deliveryManager.trackCritical', async () => {
      const ctx = createTestContext();
      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
      });

      await ctx.processor.processLogs([log]);

      // trackCritical called for both players with match:found
      const calls = vi.mocked(ctx.deliveryManager.trackCritical).mock.calls;
      const matchFoundCalls = calls.filter(
        (c: unknown[]) => (c[1] as { type?: string })?.type === 'match:found',
      );
      expect(matchFoundCalls).toHaveLength(2);

      const p1Call = matchFoundCalls.find((c: unknown[]) => c[0] === PLAYER1.toLowerCase());
      const p2Call = matchFoundCalls.find((c: unknown[]) => c[0] === PLAYER2.toLowerCase());
      expect(p1Call).toBeDefined();
      expect(p2Call).toBeDefined();
    });

    it('P.3 — sends duel:resolving to both players for instant games', async () => {
      const ctx = createTestContext();
      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
      });

      await ctx.processor.processLogs([log]);

      // duel:resolving sent via sessions.notifyPlayers (fire-and-forget, non-critical)
      const calls = vi.mocked(ctx.sessions.notifyPlayers).mock.calls;
      const resolvingCall = calls.find(
        (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:resolving',
      );
      expect(resolvingCall).toBeDefined();
      expect(
        (resolvingCall?.[1] as { payload: { duelId: string } } | undefined)?.payload.duelId,
      ).toBe('1');
    });

    it('P.4 — tracks VRF request hash when available on-chain', async () => {
      const vrfHash = '0xabcdef0000000000000000000000000000000000000000000000000000000001';
      const ctx = createTestContext({ vrfHash });
      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
      });

      await ctx.processor.processLogs([log]);

      // VRF request tracked in duelState
      const trackedDuel = ctx.duelState.getDuelByVrfRequest(vrfHash);
      expect(trackedDuel).toBe('1');
    });

    it('P.5 — match:found includes correct duelId, opponent, gameType, entryAmount', async () => {
      const ctx = createTestContext();
      const log = makeLog('DuelCreated', {
        duelId: 42n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 5_000000n,
      });

      await ctx.processor.processLogs([log]);

      const calls = vi.mocked(ctx.deliveryManager.trackCritical).mock.calls;
      // Player1's match:found should show player2 as opponent
      const p1Call = calls.find(
        (c: unknown[]) =>
          c[0] === PLAYER1.toLowerCase() && (c[1] as { type?: string })?.type === 'match:found',
      );
      expect((p1Call?.[1] as { payload: Record<string, unknown> } | undefined)?.payload).toEqual(
        expect.objectContaining({
          duelId: '42',
          opponent: PLAYER2.toLowerCase(),
          gameType: COIN_FLIP,
          entryAmount: '5000000',
        }),
      );

      // Player2's match:found should show player1 as opponent
      const p2Call = calls.find(
        (c: unknown[]) =>
          c[0] === PLAYER2.toLowerCase() && (c[1] as { type?: string })?.type === 'match:found',
      );
      expect((p2Call?.[1] as { payload: { opponent: string } } | undefined)?.payload.opponent).toBe(
        PLAYER1.toLowerCase(),
      );
    });
  });

  describe('DuelResolved', () => {
    // Helper: pre-register a duel so handleDuelResolved can find it
    function seedDuel(ctx: TestContext, duelId = 1n) {
      ctx.duelState.addDuel({
        duelId,
        player1: PLAYER1.toLowerCase() as `0x${string}`,
        player2: PLAYER2.toLowerCase() as `0x${string}`,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
        status: WorkerDuelStatus.ACTIVE,
        seed: null,
        winner: null,
        createdAt: Date.now(),
        resolvedAt: null,
      });
    }

    it('P.6 — sends duel:resolved to both players via deliveryManager.trackCritical', async () => {
      const ctx = createTestContext();
      seedDuel(ctx);
      const log = makeLog('DuelResolved', {
        duelId: 1n,
        winner: PLAYER1,
        seed: 12345n,
        gameType: COIN_FLIP,
        prize: 1_900000n,
        fee: 100000n,
      });

      await ctx.processor.processLogs([log]);

      const calls = vi.mocked(ctx.deliveryManager.trackCritical).mock.calls;
      const resolvedCalls = calls.filter(
        (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:resolved',
      );
      expect(resolvedCalls).toHaveLength(2);
    });

    it('P.7 — calls matchmaking.clearDuel for BOTH players', async () => {
      const ctx = createTestContext();
      seedDuel(ctx);
      // Put players in duel state in matchmaking
      await ctx.matchmaking.addPlayer(PLAYER1.toLowerCase() as `0x${string}`, 1, COIN_FLIP);
      await ctx.matchmaking.addPlayer(PLAYER2.toLowerCase() as `0x${string}`, 1, COIN_FLIP);
      await ctx.matchmaking.tryMatch(1, COIN_FLIP);

      const log = makeLog('DuelResolved', {
        duelId: 1n,
        winner: PLAYER1,
        seed: 12345n,
        gameType: COIN_FLIP,
        prize: 1_900000n,
        fee: 100000n,
      });

      await ctx.processor.processLogs([log]);

      // Both players should no longer be in duel
      expect(await ctx.matchmaking.isInDuel(PLAYER1.toLowerCase() as `0x${string}`)).toBe(false);
      expect(await ctx.matchmaking.isInDuel(PLAYER2.toLowerCase() as `0x${string}`)).toBe(false);
    });

    it('P.8 — duel:resolved includes winner, seed, gameType in payload', async () => {
      const ctx = createTestContext();
      seedDuel(ctx);
      const log = makeLog('DuelResolved', {
        duelId: 1n,
        winner: PLAYER1,
        seed: 99999n,
        gameType: COIN_FLIP,
        prize: 1_900000n,
        fee: 100000n,
      });

      await ctx.processor.processLogs([log]);

      const calls = vi.mocked(ctx.deliveryManager.trackCritical).mock.calls;
      const resolvedCall = calls.find(
        (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:resolved',
      );
      expect(
        (resolvedCall?.[1] as { payload: Record<string, unknown> } | undefined)?.payload,
      ).toEqual(
        expect.objectContaining({
          duelId: '1',
          winner: PLAYER1.toLowerCase(),
          seed: '99999',
          gameType: COIN_FLIP,
        }),
      );
    });

    it('P.9 — updates duelState (resolveDuel)', async () => {
      const ctx = createTestContext();
      seedDuel(ctx);
      const log = makeLog('DuelResolved', {
        duelId: 1n,
        winner: PLAYER1,
        seed: 12345n,
        gameType: COIN_FLIP,
        prize: 1_900000n,
        fee: 100000n,
      });

      await ctx.processor.processLogs([log]);

      const duel = ctx.duelState.getDuel('1');
      expect(duel!.status).toBe(WorkerDuelStatus.RESOLVED);
      expect(duel!.winner).toBe(PLAYER1.toLowerCase());
    });
  });

  describe('DuelCancelled', () => {
    function seedDuel(ctx: TestContext, duelId = 1n) {
      ctx.duelState.addDuel({
        duelId,
        player1: PLAYER1.toLowerCase() as `0x${string}`,
        player2: PLAYER2.toLowerCase() as `0x${string}`,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
        status: WorkerDuelStatus.ACTIVE,
        seed: null,
        winner: null,
        createdAt: Date.now(),
        resolvedAt: null,
      });
    }

    it('P.10 — sends duel:cancelled to both players via deliveryManager', async () => {
      const ctx = createTestContext();
      seedDuel(ctx);
      const log = makeLog('DuelCancelled', { duelId: 1n });

      await ctx.processor.processLogs([log]);

      const calls = vi.mocked(ctx.deliveryManager.trackCritical).mock.calls;
      const cancelledCalls = calls.filter(
        (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled',
      );
      expect(cancelledCalls).toHaveLength(2);
    });

    it('P.11 — calls matchmaking.clearDuel for both players', async () => {
      const ctx = createTestContext();
      seedDuel(ctx);
      await ctx.matchmaking.addPlayer(PLAYER1.toLowerCase() as `0x${string}`, 1, COIN_FLIP);
      await ctx.matchmaking.addPlayer(PLAYER2.toLowerCase() as `0x${string}`, 1, COIN_FLIP);
      await ctx.matchmaking.tryMatch(1, COIN_FLIP);

      const log = makeLog('DuelCancelled', { duelId: 1n });
      await ctx.processor.processLogs([log]);

      expect(await ctx.matchmaking.isInDuel(PLAYER1.toLowerCase() as `0x${string}`)).toBe(false);
      expect(await ctx.matchmaking.isInDuel(PLAYER2.toLowerCase() as `0x${string}`)).toBe(false);
    });

    it('P.12 — updates duelState (cancelDuel)', async () => {
      const ctx = createTestContext();
      seedDuel(ctx);
      const log = makeLog('DuelCancelled', { duelId: 1n });

      await ctx.processor.processLogs([log]);

      const duel = ctx.duelState.getDuel('1');
      expect(duel!.status).toBe(WorkerDuelStatus.CANCELLED);
    });
  });

  describe('DuelResolved — feed push does not block resolution', () => {
    it('P.21 — resolution completes even when feed pipeline never settles', async () => {
      const { EventProcessor } = await import('./processor.js');
      const { DuelStateManager, WorkerDuelStatus } = await import('../duels/state.js');

      const duelState = new DuelStateManager();
      duelState.addDuel({
        duelId: 1n,
        player1: PLAYER1.toLowerCase() as `0x${string}`,
        player2: PLAYER2.toLowerCase() as `0x${string}`,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
        status: WorkerDuelStatus.ACTIVE,
        seed: null,
        winner: null,
        createdAt: Date.now(),
        resolvedAt: null,
      });

      // Redis pipeline that never settles — simulates a hung Redis.
      // The feed push is fire-and-forget (no await), so the duel resolution
      // must NOT wait for it to settle.
      const hungPipeline = vi.fn(() => ({
        lpush: vi.fn().mockReturnThis(),
        ltrim: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        exec: vi.fn(
          () =>
            new Promise(() => {
              /* never resolves */
            }),
        ),
      }));

      const redis = {
        pipeline: hungPipeline,
        connect: vi.fn().mockResolvedValue(undefined),
        ping: vi.fn().mockResolvedValue('PONG'),
        on: vi.fn(),
        lrange: vi.fn().mockResolvedValue([]),
        get: vi.fn().mockResolvedValue(null),
        lpush: vi.fn().mockResolvedValue(1),
        ltrim: vi.fn().mockResolvedValue(1),
      } as unknown as import('ioredis').Redis;

      const processor = new EventProcessor(
        duelState,
        {
          notifyPlayer: vi.fn().mockReturnValue(true),
          notifyPlayers: vi.fn(),
          register: vi.fn(),
          remove: vi.fn(),
          get: vi.fn(),
          onlineCount: 0,
          values: vi.fn().mockReturnValue([]),
          entries: vi.fn().mockReturnValue([]),
          closeAll: vi.fn(),
        } as unknown as import('../ws/sessions.js').SessionManager,
        new (await import('../matchmaking/queue.js')).MatchmakingQueue(),
        {
          emit: vi.fn(),
          on: vi.fn(),
          off: vi.fn(),
        } as unknown as import('../infra/event-bus.js').TypedEventBus,
        undefined,
        '0x3333333333333333333333333333333333333333',
        undefined,
        undefined,
        undefined,
        undefined,
        redis,
      );

      const log = makeLog('DuelResolved', {
        duelId: 1n,
        winner: PLAYER1,
        seed: 42n,
        gameType: COIN_FLIP,
        prize: 1_900000n,
        fee: 100000n,
      });

      // Must resolve — feed push is fire-and-forget, never settles.
      await expect(processor.processLogs([log])).resolves.toBeUndefined();

      // Pipeline was invoked (feed push dispatched).
      expect(hungPipeline).toHaveBeenCalledTimes(1);

      // Duel is resolved — feed hang did NOT block the durable path.
      const duel = duelState.getDuel('1');
      expect(duel).toBeDefined();
      expect(duel!.status).toBe(WorkerDuelStatus.RESOLVED);
    });
  });

  describe('Event deduplication', () => {
    it('P.13 — same event log processed twice → second time is no-op', async () => {
      const ctx = createTestContext();
      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
      });

      await ctx.processor.processLogs([log]);
      const firstCallCount = vi.mocked(ctx.deliveryManager.trackCritical).mock.calls.length;

      // Process the same log again
      await ctx.processor.processLogs([log]);
      const secondCallCount = vi.mocked(ctx.deliveryManager.trackCritical).mock.calls.length;

      // No additional calls — second processing was deduped
      expect(secondCallCount).toBe(firstCallCount);
    });
  });

  describe('Cross-cutting', () => {
    it('P.14 — deliveryManager not provided → falls back to sessions.notifyPlayer', async () => {
      const ctx = createTestContext({ noDeliveryManager: true });
      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
      });

      await ctx.processor.processLogs([log]);

      // Should use sessions.notifyPlayer instead of deliveryManager
      expect(ctx.sessions.notifyPlayer).toHaveBeenCalled();
      const calls = vi.mocked(ctx.sessions.notifyPlayer).mock.calls;
      const matchFoundCalls = calls.filter(
        (c: unknown[]) => (c[1] as { type?: string })?.type === 'match:found',
      );
      expect(matchFoundCalls).toHaveLength(2);
    });

    it('P.15 — VRF tracking fails → non-fatal, logs warning, continues', async () => {
      const ctx = createTestContext();
      // Make readContract throw
      ctx.publicClient.readContract.mockRejectedValue(new Error('RPC timeout'));

      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
      });

      // Should NOT throw
      await expect(ctx.processor.processLogs([log])).resolves.toBeUndefined();

      // Duel was still registered despite VRF tracking failure
      const duel = ctx.duelState.getDuel('1');
      expect(duel).toBeDefined();

      // match:found was still sent
      const calls = vi.mocked(ctx.deliveryManager.trackCritical).mock.calls;
      expect(calls.length).toBeGreaterThan(0);
    });
  });

  describe('Receipt verification (post-receipt safety)', () => {
    it('P.16 — reverted tx → event skipped, no state mutation', async () => {
      const ctx = createTestContext();
      // Mock getTransactionReceipt to return reverted status
      const mockGetReceipt = vi.fn().mockResolvedValue({ status: 'reverted' });
      Object.defineProperty(ctx.publicClient, 'getTransactionReceipt', {
        value: mockGetReceipt,
        configurable: true,
      });

      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
      });

      await ctx.processor.processLogs([log]);

      // Receipt was checked
      expect(mockGetReceipt).toHaveBeenCalledWith({ hash: TX_HASH });

      // No state mutation — duel was NOT registered
      expect(ctx.duelState.getDuel('1')).toBeUndefined();

      // No notifications sent
      expect(ctx.deliveryManager.trackCritical).not.toHaveBeenCalled();
    });

    it('P.17 — mixed batch (1 success + 1 revert) → only success event processed', async () => {
      const ctx = createTestContext();
      const TX_SUCCESS =
        '0x1111111111111111111111111111111111111111111111111111111111111111' as `0x${string}`;
      const TX_REVERT =
        '0x2222222222222222222222222222222222222222222222222222222222222222' as `0x${string}`;

      const mockGetReceipt = vi.fn().mockImplementation(({ hash }: { hash: string }) => {
        if (hash === TX_SUCCESS) return Promise.resolve({ status: 'success' });
        return Promise.resolve({ status: 'reverted' });
      });
      Object.defineProperty(ctx.publicClient, 'getTransactionReceipt', {
        value: mockGetReceipt,
        configurable: true,
      });

      const successLog = makeLog(
        'DuelCreated',
        {
          duelId: 1n,
          player1: PLAYER1,
          player2: PLAYER2,
          gameType: COIN_FLIP,
          tierId: 1,
          entryAmount: 1_000000n,
        },
        { transactionHash: TX_SUCCESS },
      );

      const revertLog = makeLog(
        'DuelCreated',
        {
          duelId: 2n,
          player1: PLAYER1,
          player2: PLAYER2,
          gameType: COIN_FLIP,
          tierId: 1,
          entryAmount: 1_000000n,
        },
        { transactionHash: TX_REVERT },
      );

      await ctx.processor.processLogs([successLog, revertLog]);

      // Only duel 1 registered (from successful tx)
      expect(ctx.duelState.getDuel('1')).toBeDefined();
      expect(ctx.duelState.getDuel('2')).toBeUndefined();
    });

    it('P.18 — no publicClient → receipt check skipped, events processed normally', async () => {
      // Create context WITHOUT publicClient
      const ctx = createTestContext();
      const processorNoClient = new (await import('./processor.js')).EventProcessor(
        ctx.duelState,
        ctx.sessions,
        ctx.matchmaking,
        ctx.bus,
        undefined, // no publicClient
        undefined,
        ctx.deliveryManager,
      );

      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
      });

      // Should process normally without receipt check
      await processorNoClient.processLogs([log]);

      expect(ctx.duelState.getDuel('1')).toBeDefined();
    });

    it('P.19 — receipt check RPC error → event still processed (defensive)', async () => {
      const ctx = createTestContext();
      const mockGetReceipt = vi.fn().mockRejectedValue(new Error('RPC timeout'));
      Object.defineProperty(ctx.publicClient, 'getTransactionReceipt', {
        value: mockGetReceipt,
        configurable: true,
      });

      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000000n,
      });

      // Should NOT throw — receipt check failure is non-fatal
      await expect(ctx.processor.processLogs([log])).resolves.toBeUndefined();

      // Event was still processed despite receipt check failure
      expect(ctx.duelState.getDuel('1')).toBeDefined();
    });

    it('P.20 — batch with multiple events from same tx → single receipt check', async () => {
      const ctx = createTestContext();
      const mockGetReceipt = vi.fn().mockResolvedValue({ status: 'success' });
      Object.defineProperty(ctx.publicClient, 'getTransactionReceipt', {
        value: mockGetReceipt,
        configurable: true,
      });

      // Two events from the same transaction
      const log1 = makeLog(
        'Deposited',
        {
          player: PLAYER1,
          amount: 1_000000n,
        },
        { transactionHash: TX_HASH, logIndex: 0 },
      );

      const log2 = makeLog(
        'DuelCreated',
        {
          duelId: 1n,
          player1: PLAYER1,
          player2: PLAYER2,
          gameType: COIN_FLIP,
          tierId: 1,
          entryAmount: 1_000000n,
        },
        { transactionHash: TX_HASH, logIndex: 1 },
      );

      await ctx.processor.processLogs([log1, log2]);

      // Receipt checked only ONCE for the shared txHash
      expect(mockGetReceipt).toHaveBeenCalledTimes(1);
      expect(mockGetReceipt).toHaveBeenCalledWith({ hash: TX_HASH });
    });
  });
});
