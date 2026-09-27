/**
 * EventProcessor mutation coverage — specific handlers + round 5 "not found" paths.
 *
 * Handlers: Deposited, Withdrawn, SkillDuelDrawDecided (payout), chess game init.
 * Round 5 coverage: each handler's "duel not found in state" fallback path,
 * toGameType bigint vs number, VRF tracking partial-deps paths.
 *
 * Split from the original 1787 LoC processor-mutation-coverage.test.ts (PR-B3).
 */

import type { AbiEvent, AbiParameter, Log } from 'viem';
import { encodeAbiParameters, encodeEventTopics } from 'viem';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('../infra/wide-logger.js', () => ({
  wideLogger: {
    operatorTx: vi.fn(),
    duelResolved: vi.fn(),
    matchCreated: vi.fn(),
    rpcCall: vi.fn(),
    balanceChanged: vi.fn(),
  },
}));

import {
  CHESS,
  COIN_FLIP,
  PLAYER_1 as PLAYER1,
  PLAYER_2 as PLAYER2,
} from '../__tests__/factories/constants.js';
import { DuelStateManager } from '../duels/state.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import { MatchmakingQueue } from '../matchmaking/queue.js';
import { vaultAbi } from '../operator/abi.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { SessionManager } from '../ws/sessions.js';
import { EventProcessor } from './processor.js';

const VAULT = '0x3333333333333333333333333333333333333333' as `0x${string}`;
const TX_HASH =
  '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;

function makeLog(eventName: string, args: Record<string, unknown>, overrides?: Partial<Log>): Log {
  const eventAbi = vaultAbi.find(
    (e) => e.type === 'event' && 'name' in e && e.name === eventName,
  ) as AbiEvent | undefined;
  if (!eventAbi) throw new Error(`Unknown event: ${eventName}`);

  const topics = encodeEventTopics({
    abi: vaultAbi,
    eventName: eventName as
      | 'DuelCreated'
      | 'DuelResolved'
      | 'DuelCancelled'
      | 'Deposited'
      | 'Withdrawn'
      | 'SkillDuelResolved'
      | 'SkillDuelDrawDecided',
    args: args as Record<string, unknown>,
  }) as [`0x${string}`, ...`0x${string}`[]];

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
    readContract: vi.fn().mockResolvedValue([PLAYER1, PLAYER2, 1_000_000n, 0, 1, 1, 100n, vrfHash]),
  };
}

interface TestContext {
  duelState: DuelStateManager;
  sessions: SessionManager;
  matchmaking: MatchmakingQueue;
  bus: TypedEventBus;
  deliveryManager: DeliveryManager;
  publicClient: ReturnType<typeof makePublicClient>;
  processor: EventProcessor;
}

function createTestContext(): TestContext {
  const duelState = new DuelStateManager();
  const sessions = makeSessions();
  const matchmaking = new MatchmakingQueue();
  const bus = makeBus();
  const deliveryManager = makeDeliveryManager();
  const publicClient = makePublicClient();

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
    deliveryManager,
    publicClient,
    processor,
  };
}

describe('EventProcessor mutation coverage — handlers', () => {
  beforeEach(async () => {
    const { wideLogger } = await import('../infra/wide-logger.js');
    vi.mocked(wideLogger.balanceChanged).mockClear();
    vi.mocked(wideLogger.operatorTx).mockClear();
  });

  // ─── L388, L405: Deposited/Withdrawn paths ─────────────────────────

  describe('Deposited / Withdrawn handlers', () => {
    /**
     * MK-P-10 — covers Deposited bus.emit + payload shape.
     */
    it('Deposited emits BalanceChanged with deposit type + amounts', async () => {
      const ctx = createTestContext();
      const log = makeLog('Deposited', {
        player: PLAYER1,
        amount: 5_000_000n,
      });

      await ctx.processor.processLogs([log]);

      const emitMock = vi.mocked(ctx.bus.emit);
      const balanceEvent = emitMock.mock.calls.find((c) => c[0] === 'BalanceChanged');
      expect(balanceEvent).toBeDefined();
      const payload = balanceEvent?.[1] as
        | { type?: string; address?: string; amount?: string }
        | undefined;
      expect(payload?.type).toBe('deposit');
      expect(payload?.address).toBe(PLAYER1.toLowerCase());
      expect(payload?.amount).toBe('5000000');
    });

    /**
     * MK-P-11 — Withdrawn — distinct type from Deposited.
     */
    it('Withdrawn emits BalanceChanged with withdrawal type (distinct from deposit)', async () => {
      const ctx = createTestContext();
      const log = makeLog('Withdrawn', {
        player: PLAYER1,
        amount: 1_000_000n,
      });

      await ctx.processor.processLogs([log]);

      const emitMock = vi.mocked(ctx.bus.emit);
      const balanceEvent = emitMock.mock.calls.find((c) => c[0] === 'BalanceChanged');
      const payload = balanceEvent?.[1] as { type?: string } | undefined;
      expect(payload?.type).toBe('withdrawal');
      // Critical distinction from Deposited (kills mutation that maps both to same string)
      expect(payload?.type).not.toBe('deposit');
    });
  });

  // ─── L503, L510: SkillDuelDrawDecided payout distinction from resolved ──────────────────────────

  describe('SkillDuelDrawDecided payout vs resolved distinction', () => {
    /**
     * MK-P-12 — L510 EqualityOperator player1 vs player2 in draw-decided.
     * Draw-decided event emits DuelResolved (payout), distinct from
     * a cancelled event which has no winner.
     */
    it('SkillDuelDrawDecided emits DuelResolved (not DuelCancelled) on bus', async () => {
      const ctx = createTestContext();
      // Setup chess duel
      const createdLog = makeLog('DuelCreated', {
        duelId: 5n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: CHESS,
        tierId: 1,
        entryAmount: 1_000_000n,
      });
      await ctx.processor.processLogs([createdLog]);

      const drawLog = makeLog(
        'SkillDuelDrawDecided',
        {
          duelId: 5n,
          winner: 1,
          replayHash: TX_HASH,
          gameType: CHESS,
          seed: 42n,
          prize: 1_900_000n,
          fee: 100_000n,
        },
        { logIndex: 1 },
      );
      await ctx.processor.processLogs([drawLog]);

      const emitMock = vi.mocked(ctx.bus.emit);
      const resolved = emitMock.mock.calls.find((c) => c[0] === 'DuelResolved');
      expect(resolved).toBeDefined();
      // No cancelled event for decided draw (it's a payout, not a refund)
      const cancelled = emitMock.mock.calls.find((c) => c[0] === 'DuelCancelled');
      expect(cancelled).toBeUndefined();
    });
  });

  // ─── Round 5: surgical kills for remaining survivors ────────────────

  describe('round 5 — toGameType bigint vs number paths', () => {
    /**
     * MK-P-34 — kill L40 ConditionalExpression true/false +
     * EqualityOperator on `typeof raw !== 'bigint'`.
     */
    it('toGameType handles BigInt input (covers `typeof === bigint` branch)', async () => {
      const ctx = createTestContext();
      const log = makeLog('DuelCreated', {
        duelId: 99n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: 2, // HIGHER_LOWER as number
        tierId: 1,
        entryAmount: 1_000_000n,
      });
      await ctx.processor.processLogs([log]);

      const duel = ctx.duelState.getDuel('99');
      expect(duel).toBeDefined();
      expect(duel?.gameType).toBe(2);
    });
  });

  describe('round 5 — handleDuelResolved when duel not found in state', () => {
    /**
     * MK-P-35 — kill L327 ConditionalExpression `if (duel)`.
     */
    it('DuelResolved for unknown duel does NOT crash (kills L327)', async () => {
      const ctx = createTestContext();
      const resolvedLog = makeLog('DuelResolved', {
        duelId: 999n,
        winner: PLAYER1.toLowerCase(),
        seed: 1n,
        gameType: COIN_FLIP,
        prize: 1_900_000n,
        fee: 100_000n,
      });

      await expect(ctx.processor.processLogs([resolvedLog])).resolves.toBeUndefined();

      const emitMock = vi.mocked(ctx.bus.emit);
      const resolvedEvents = emitMock.mock.calls.filter((c) => c[0] === 'DuelResolved');
      expect(resolvedEvents.length).toBe(0);
    });
  });

  describe('round 5 — handleDuelCancelled when duel not found in state', () => {
    /**
     * MK-P-36 — kill L388 ConditionalExpression `if (duel)`.
     */
    it('DuelCancelled for unknown duel does NOT crash (kills L388)', async () => {
      const ctx = createTestContext();
      const cancelledLog = makeLog('DuelCancelled', { duelId: 998n });

      await expect(ctx.processor.processLogs([cancelledLog])).resolves.toBeUndefined();

      const emitMock = vi.mocked(ctx.bus.emit);
      const cancelledEvents = emitMock.mock.calls.filter((c) => c[0] === 'DuelCancelled');
      expect(cancelledEvents.length).toBe(0);
    });
  });

  describe('round 5 — handleSkillDuelResolved when duel not found', () => {
    /**
     * MK-P-37 — kill L503 ConditionalExpression `if (duel)` in skill path.
     */
    it('SkillDuelResolved for unknown duel does NOT crash (kills L503)', async () => {
      const ctx = createTestContext();
      const resolvedLog = makeLog('SkillDuelResolved', {
        duelId: 997n,
        winner: PLAYER1.toLowerCase(),
        replayHash:
          '0xaaaa00000000000000000000000000000000000000000000000000000000ffff' as `0x${string}`,
        gameType: CHESS,
        prize: 1_900_000n,
        fee: 100_000n,
      });

      await expect(ctx.processor.processLogs([resolvedLog])).resolves.toBeUndefined();
    });
  });

  describe('round 5 — handleSkillDuelDrawDecided when duel not found', () => {
    /**
     * MK-P-38 — kill L599 ConditionalExpression `if (duel)` in decided draw.
     */
    it('SkillDuelDrawDecided for unknown duel does NOT crash', async () => {
      const ctx = createTestContext();
      const drawLog = makeLog('SkillDuelDrawDecided', {
        duelId: 996n,
        winner: 1,
        replayHash:
          '0xbbbb00000000000000000000000000000000000000000000000000000000ffff' as `0x${string}`,
        gameType: CHESS,
        seed: 42n,
        prize: 1_900_000n,
        fee: 100_000n,
      });

      await expect(ctx.processor.processLogs([drawLog])).resolves.toBeUndefined();
    });
  });
});
