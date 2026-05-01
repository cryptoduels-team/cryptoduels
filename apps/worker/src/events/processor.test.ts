/**
 * EventProcessor tests — TDD for on-chain event handling.
 *
 * Tests DuelCreated, DuelResolved, DuelCancelled event processing.
 * Uses REAL DuelStateManager and MatchmakingQueue. Mocks sessions,
 * deliveryManager, publicClient, and bus.
 */

import type { AbiEvent, AbiParameter, Log } from 'viem';
import { encodeAbiParameters, encodeEventTopics } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import { DuelStateManager, WorkerDuelStatus } from '../duels/state.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import { MatchmakingQueue } from '../matchmaking/queue.js';
import { vaultAbi } from '../operator/abi.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { SessionManager } from '../ws/sessions.js';
import { EventProcessor } from './processor.js';

// ── Constants ──────────────────────────────────────────────────────────

import {
  CHESS,
  COIN_FLIP,
  PLAYER_1 as PLAYER1,
  PLAYER_2 as PLAYER2,
} from '../__tests__/factories/constants.js';

const VAULT = '0x3333333333333333333333333333333333333333' as `0x${string}`;
const TX_HASH =
  '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;

// ── Helpers ───────────────────────────────────────────────────────────

/**
 * Build a mock Log with properly encoded topics + data from vault ABI.
 * Uses encodeEventTopics for indexed params and encodeAbiParameters for non-indexed.
 */
function makeLog(eventName: string, args: Record<string, unknown>, overrides?: Partial<Log>): Log {
  // Cast to AbiEvent at the boundary: vaultAbi entries narrow as a discriminated
  // union but the const-tuple inferred shape (anonymous: false literal) doesn't
  // structurally match the wider AbiEvent type from viem.
  const eventAbi = vaultAbi.find(
    (e) => e.type === 'event' && 'name' in e && e.name === eventName,
  ) as AbiEvent | undefined;
  if (!eventAbi) throw new Error(`Unknown event: ${eventName}`);

  // Encode topics (event selector + indexed params).
  // `eventName` is widened to `string` for our generic helper; cast at the
  // viem call boundary because encodeEventTopics' const-narrowed eventName
  // type cannot accept an arbitrary string.
  const topics = encodeEventTopics({
    abi: vaultAbi,
    eventName: eventName as 'DuelCreated' | 'DuelResolved' | 'DuelCancelled' | 'Deposited' | 'Withdrawn' | 'SkillDuelResolved' | 'SkillDuelDraw',
    args: args as Record<string, unknown>,
  }) as [`0x${string}`, ...`0x${string}`[]];

  // Encode non-indexed params as data
  type IndexedAbiParam = AbiParameter & { indexed?: boolean };
  const nonIndexedInputs = eventAbi.inputs.filter((i: IndexedAbiParam) => !i.indexed);
  const nonIndexedValues = nonIndexedInputs.map((i: AbiParameter) => args[i.name ?? '']);
  const data =
    nonIndexedInputs.length > 0
      ? encodeAbiParameters(nonIndexedInputs as readonly AbiParameter[], nonIndexedValues)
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
    get onlineCount() {
      return 0;
    },
    values: vi.fn(),
    entries: vi.fn(),
  } as unknown as SessionManager;
}

function makeDeliveryManager(): DeliveryManager {
  return {
    trackCritical: vi.fn(),
    acknowledge: vi.fn(),
    clear: vi.fn(),
    get pendingCount() {
      return 0;
    },
  } as unknown as DeliveryManager;
}

function makeBus(): TypedEventBus {
  return {
    emit: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  } as unknown as TypedEventBus;
}

function makePublicClient(
  vrfHash = '0x0000000000000000000000000000000000000000000000000000000000000000',
) {
  return {
    readContract: vi.fn().mockResolvedValue([
      PLAYER1, // player1
      PLAYER2, // player2
      1_000000n, // amount
      0, // gameType
      1, // tier
      1, // status (ACTIVE)
      100n, // createdBlock
      vrfHash, // vrfRequestHash
    ]),
  };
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
    publicClient as unknown as import('viem').PublicClient,
    VAULT,
    deliveryManager as unknown as DeliveryManager,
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
      // biome-ignore lint/style/noNonNullAssertion: test — duel verified defined above
      expect(duel!.player1).toBe(PLAYER1.toLowerCase());
      // biome-ignore lint/style/noNonNullAssertion: test — duel verified defined above
      expect(duel!.player2).toBe(PLAYER2.toLowerCase());
      // biome-ignore lint/style/noNonNullAssertion: test — duel verified defined above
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
      expect((resolvingCall?.[1] as { payload: { duelId: string } }).payload.duelId).toBe('1');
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
      expect((p1Call?.[1] as { payload: Record<string, unknown> }).payload).toEqual(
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
      expect((p2Call?.[1] as { payload: { opponent: string } }).payload.opponent).toBe(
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
      expect((resolvedCall?.[1] as { payload: Record<string, unknown> }).payload).toEqual(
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
      // biome-ignore lint/style/noNonNullAssertion: test — duel verified defined by getDuel
      expect(duel!.status).toBe(WorkerDuelStatus.RESOLVED);
      // biome-ignore lint/style/noNonNullAssertion: test — duel verified defined by getDuel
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
      // biome-ignore lint/style/noNonNullAssertion: test — duel verified defined by getDuel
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
      expect((balanceCall?.[1] as { address: string }).address).toBe(PLAYER1.toLowerCase());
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
      const payload = (gameOverCalls[0]?.[1] as { payload: { winner: unknown } }).payload;
      expect(payload.winner).toBeNull();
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
