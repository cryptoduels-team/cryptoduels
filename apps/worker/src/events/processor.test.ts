/**
 * EventProcessor tests — TDD for on-chain event handling.
 *
 * Tests DuelCreated, DuelResolved, DuelCancelled event processing.
 * Uses REAL DuelStateManager and MatchmakingQueue. Mocks sessions,
 * deliveryManager, publicClient, and bus.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventProcessor } from './processor.js';
import { DuelStateManager, WorkerDuelStatus } from '../duels/state.js';
import { MatchmakingQueue } from '../matchmaking/queue.js';
import { GameType as GT } from '@cryptoduels/shared/src/types/duel.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { Log } from 'viem';
import { encodeEventTopics, encodeAbiParameters } from 'viem';
import { vaultAbi } from '../operator/abi.js';
import type { SessionManager } from '../ws/sessions.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { TypedEventBus } from '../infra/event-bus.js';

// ── Constants ──────────────────────────────────────────────────────────

const PLAYER1 = '0x1111111111111111111111111111111111111111' as `0x${string}`;
const PLAYER2 = '0x2222222222222222222222222222222222222222' as `0x${string}`;
const VAULT = '0x3333333333333333333333333333333333333333' as `0x${string}`;
const COIN_FLIP: GameType = GT.COIN_FLIP;
const TX_HASH = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;

// ── Helpers ───────────────────────────────────────────────────────────

/**
 * Build a mock Log with properly encoded topics + data from vault ABI.
 * Uses encodeEventTopics for indexed params and encodeAbiParameters for non-indexed.
 */
function makeLog(
  eventName: string,
  args: Record<string, unknown>,
  overrides?: Partial<Log>,
): Log {
  const eventAbi = vaultAbi.find(
    (e: any) => e.type === 'event' && e.name === eventName,
  ) as any;
  if (!eventAbi) throw new Error(`Unknown event: ${eventName}`);

  // Encode topics (event selector + indexed params)
  const topics = encodeEventTopics({
    abi: vaultAbi,
    eventName,
    args: args as any,
  }) as [`0x${string}`, ...`0x${string}`[]];

  // Encode non-indexed params as data
  const nonIndexedInputs = eventAbi.inputs.filter((i: any) => !i.indexed);
  const nonIndexedValues = nonIndexedInputs.map((i: any) => args[i.name]);
  const data = nonIndexedInputs.length > 0
    ? encodeAbiParameters(nonIndexedInputs, nonIndexedValues)
    : '0x';

  return {
    address: VAULT,
    blockHash: '0x0000000000000000000000000000000000000000000000000000000000000001',
    blockNumber: 100n,
    data,
    logIndex: overrides?.logIndex ?? 0,
    topics,
    transactionHash: overrides?.transactionHash ?? TX_HASH,
    transactionIndex: 0,
    removed: false,
    ...overrides,
  } as Log;
}

function makeSessions(): SessionManager {
  return {
    notifyPlayer: vi.fn().mockReturnValue(true),
    notifyPlayers: vi.fn(),
    get: vi.fn().mockReturnValue(undefined),
    register: vi.fn(),
    remove: vi.fn(),
    closeAll: vi.fn(),
    get onlineCount() { return 0; },
    values: vi.fn(),
    entries: vi.fn(),
  } as any;
}

function makeDeliveryManager(): DeliveryManager {
  return {
    trackCritical: vi.fn(),
    acknowledge: vi.fn(),
    clear: vi.fn(),
    get pendingCount() { return 0; },
  } as any;
}

function makeBus(): TypedEventBus {
  return {
    emit: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  } as any;
}

function makePublicClient(vrfHash = '0x0000000000000000000000000000000000000000000000000000000000000000') {
  return {
    readContract: vi.fn().mockResolvedValue([
      PLAYER1,      // player1
      PLAYER2,      // player2
      1_000000n,    // amount
      0,            // gameType
      1,            // tier
      1,            // status (ACTIVE)
      100n,         // createdBlock
      vrfHash,      // vrfRequestHash
    ]),
  } as any;
}

// ── Setup ─────────────────────────────────────────────────────────────

interface TestContext {
  duelState: DuelStateManager;
  sessions: SessionManager;
  matchmaking: MatchmakingQueue;
  bus: TypedEventBus;
  deliveryManager: DeliveryManager;
  publicClient: ReturnType<typeof makePublicClient>;
  processor: EventProcessor;
}

function createTestContext(opts?: { noDeliveryManager?: boolean; vrfHash?: string }): TestContext {
  const duelState = new DuelStateManager();
  const sessions = makeSessions();
  const matchmaking = new MatchmakingQueue();
  const bus = makeBus();
  const deliveryManager = opts?.noDeliveryManager ? undefined : makeDeliveryManager();
  const publicClient = makePublicClient(opts?.vrfHash);

  const processor = new EventProcessor(
    duelState,
    sessions,
    matchmaking,
    bus,
    publicClient,
    VAULT,
    deliveryManager as any,
  );

  return {
    duelState,
    sessions,
    matchmaking,
    bus,
    deliveryManager: deliveryManager as DeliveryManager,
    publicClient,
    processor,
  };
}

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
      const calls = (ctx.deliveryManager.trackCritical as any).mock.calls;
      const matchFoundCalls = calls.filter(
        (c: any[]) => c[1]?.type === 'match:found',
      );
      expect(matchFoundCalls).toHaveLength(2);

      const p1Call = matchFoundCalls.find((c: any[]) => c[0] === PLAYER1.toLowerCase());
      const p2Call = matchFoundCalls.find((c: any[]) => c[0] === PLAYER2.toLowerCase());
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
      const calls = (ctx.sessions.notifyPlayers as any).mock.calls;
      const resolvingCall = calls.find(
        (c: any[]) => c[1]?.type === 'duel:resolving',
      );
      expect(resolvingCall).toBeDefined();
      expect(resolvingCall[1].payload.duelId).toBe('1');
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

      const calls = (ctx.deliveryManager.trackCritical as any).mock.calls;
      // Player1's match:found should show player2 as opponent
      const p1Call = calls.find(
        (c: any[]) => c[0] === PLAYER1.toLowerCase() && c[1]?.type === 'match:found',
      );
      expect(p1Call[1].payload).toEqual(
        expect.objectContaining({
          duelId: '42',
          opponent: PLAYER2.toLowerCase(),
          gameType: COIN_FLIP,
          entryAmount: '5000000',
        }),
      );

      // Player2's match:found should show player1 as opponent
      const p2Call = calls.find(
        (c: any[]) => c[0] === PLAYER2.toLowerCase() && c[1]?.type === 'match:found',
      );
      expect(p2Call[1].payload.opponent).toBe(PLAYER1.toLowerCase());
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

      const calls = (ctx.deliveryManager.trackCritical as any).mock.calls;
      const resolvedCalls = calls.filter(
        (c: any[]) => c[1]?.type === 'duel:resolved',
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

      const calls = (ctx.deliveryManager.trackCritical as any).mock.calls;
      const resolvedCall = calls.find(
        (c: any[]) => c[1]?.type === 'duel:resolved',
      );
      expect(resolvedCall[1].payload).toEqual(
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

      const calls = (ctx.deliveryManager.trackCritical as any).mock.calls;
      const cancelledCalls = calls.filter(
        (c: any[]) => c[1]?.type === 'duel:cancelled',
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
      const firstCallCount = (ctx.deliveryManager.trackCritical as any).mock.calls.length;

      // Process the same log again
      await ctx.processor.processLogs([log]);
      const secondCallCount = (ctx.deliveryManager.trackCritical as any).mock.calls.length;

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
      const calls = (ctx.sessions.notifyPlayer as any).mock.calls;
      const matchFoundCalls = calls.filter(
        (c: any[]) => c[1]?.type === 'match:found',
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
      const calls = (ctx.deliveryManager.trackCritical as any).mock.calls;
      expect(calls.length).toBeGreaterThan(0);
    });
  });
});
