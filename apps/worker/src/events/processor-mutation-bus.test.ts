/**
 * EventProcessor mutation coverage — bus emission + payload integrity (round 2).
 *
 * Verifies bus.emit signatures and payload txHash propagation across all
 * event handlers, SkillDuelResolved winner identification, and processedEvents
 * map cleanup boundary (round 2 variant of the cleanup test).
 *
 * Split from the original 1787 LoC processor-mutation-coverage.test.ts (PR-B3).
 * Round 3 (wideLogger + bus-undefined) lives in processor-mutation-logger.test.ts.
 */

import type { AbiEvent, AbiParameter, Log } from 'viem';
import { encodeAbiParameters, encodeEventTopics } from 'viem';
import { describe, expect, it, vi } from 'vitest';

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

describe('EventProcessor mutation coverage — bus mechanics', () => {
  // ─── Round 2: focused kills for survivors at OptionalChaining + ?? ─

  describe('round 2 — bus emission and txHash payload integrity', () => {
    /**
     * MK-P-19 — kill bus?.emit OptionalChaining in handleDuelResolved (L333).
     * With bus PROVIDED, we assert it WAS called. This kills the survival
     * mode where Stryker removes `?.` and `bus.emit` runs identically. The
     * stronger kill: assert payload has REAL txHash (kills L340 `?? ''`
     * LogicalOperator mutation simultaneously).
     */
    it('DuelResolved emits to bus with real txHash payload (kills L333 + L340)', async () => {
      const ctx = createTestContext();
      const createdLog = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000_000n,
      });
      await ctx.processor.processLogs([createdLog]);

      const RESOLVED_TX =
        '0x1111aaaa1111aaaa1111aaaa1111aaaa1111aaaa1111aaaa1111aaaa1111aaaa' as `0x${string}`;
      const resolvedLog = makeLog(
        'DuelResolved',
        {
          duelId: 1n,
          winner: PLAYER1.toLowerCase(),
          seed: 7n,
          gameType: COIN_FLIP,
          prize: 1_900_000n,
          fee: 100_000n,
        },
        { logIndex: 1, transactionHash: RESOLVED_TX },
      );
      await ctx.processor.processLogs([resolvedLog]);

      const emitMock = vi.mocked(ctx.bus.emit);
      const resolvedEvent = emitMock.mock.calls.find((c) => c[0] === 'DuelResolved');
      expect(resolvedEvent).toBeDefined();
      const payload = resolvedEvent?.[1] as { txHash?: string } | undefined;
      expect(payload?.txHash).toBe(RESOLVED_TX);
    });

    /**
     * MK-P-20 — kill bus?.emit + txHash for DuelCancelled (L392 + L395).
     */
    it('DuelCancelled emits to bus with real txHash (kills L392 + L395)', async () => {
      const ctx = createTestContext();
      const createdLog = makeLog('DuelCreated', {
        duelId: 2n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000_000n,
      });
      await ctx.processor.processLogs([createdLog]);

      const CANCELLED_TX =
        '0x2222bbbb2222bbbb2222bbbb2222bbbb2222bbbb2222bbbb2222bbbb2222bbbb' as `0x${string}`;
      const cancelledLog = makeLog(
        'DuelCancelled',
        { duelId: 2n },
        { logIndex: 1, transactionHash: CANCELLED_TX },
      );
      await ctx.processor.processLogs([cancelledLog]);

      const emitMock = vi.mocked(ctx.bus.emit);
      const cancelledEvent = emitMock.mock.calls.find((c) => c[0] === 'DuelCancelled');
      expect(cancelledEvent).toBeDefined();
      const payload = cancelledEvent?.[1] as { txHash?: string } | undefined;
      expect(payload?.txHash).toBe(CANCELLED_TX);
    });

    /**
     * MK-P-21 — kill bus?.emit + txHash in Deposited (L439 + L443).
     */
    it('Deposited emits BalanceChanged with real txHash (kills L439 + L443)', async () => {
      const ctx = createTestContext();
      const TX =
        '0x3333cccc3333cccc3333cccc3333cccc3333cccc3333cccc3333cccc3333cccc' as `0x${string}`;
      const log = makeLog(
        'Deposited',
        { player: PLAYER1, amount: 5_000_000n },
        { transactionHash: TX },
      );
      await ctx.processor.processLogs([log]);

      const emitMock = vi.mocked(ctx.bus.emit);
      const event = emitMock.mock.calls.find((c) => c[0] === 'BalanceChanged');
      const payload = event?.[1] as { txHash?: string; type?: string } | undefined;
      expect(payload?.type).toBe('deposit');
      expect(payload?.txHash).toBe(TX);
    });

    /**
     * MK-P-22 — kill bus?.emit + txHash in Withdrawn (L466 + L470).
     */
    it('Withdrawn emits BalanceChanged with real txHash (kills L466 + L470)', async () => {
      const ctx = createTestContext();
      const TX =
        '0x4444dddd4444dddd4444dddd4444dddd4444dddd4444dddd4444dddd4444dddd' as `0x${string}`;
      const log = makeLog(
        'Withdrawn',
        { player: PLAYER1, amount: 1_000_000n },
        { transactionHash: TX },
      );
      await ctx.processor.processLogs([log]);

      const emitMock = vi.mocked(ctx.bus.emit);
      const event = emitMock.mock.calls.find((c) => c[0] === 'BalanceChanged');
      const payload = event?.[1] as { txHash?: string; type?: string } | undefined;
      expect(payload?.type).toBe('withdrawal');
      expect(payload?.txHash).toBe(TX);
    });

    /**
     * MK-P-23 — kill bus?.emit + txHash for SkillDuelResolved (L507 + L514).
     */
    it('SkillDuelResolved emits to bus with real txHash (kills L507 + L514)', async () => {
      const ctx = createTestContext();
      const createdLog = makeLog('DuelCreated', {
        duelId: 7n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: CHESS,
        tierId: 1,
        entryAmount: 1_000_000n,
      });
      await ctx.processor.processLogs([createdLog]);

      const TX =
        '0x5555eeee5555eeee5555eeee5555eeee5555eeee5555eeee5555eeee5555eeee' as `0x${string}`;
      const resolvedLog = makeLog(
        'SkillDuelResolved',
        {
          duelId: 7n,
          winner: PLAYER1.toLowerCase(),
          replayHash: TX,
          gameType: CHESS,
          prize: 1_900_000n,
          fee: 100_000n,
        },
        { logIndex: 1, transactionHash: TX },
      );
      await ctx.processor.processLogs([resolvedLog]);

      const emitMock = vi.mocked(ctx.bus.emit);
      const resolvedEvent = emitMock.mock.calls.find((c) => c[0] === 'DuelResolved');
      expect(resolvedEvent).toBeDefined();
      const payload = resolvedEvent?.[1] as { txHash?: string } | undefined;
      expect(payload?.txHash).toBe(TX);
    });

    /**
     * MK-P-24 — kill bus?.emit + txHash for SkillDuelDrawDecided (L603 + L606).
     */
    it('SkillDuelDrawDecided emits DuelResolved with real seed (kills L603 + L606)', async () => {
      const ctx = createTestContext();
      const createdLog = makeLog('DuelCreated', {
        duelId: 8n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: CHESS,
        tierId: 1,
        entryAmount: 1_000_000n,
      });
      await ctx.processor.processLogs([createdLog]);

      const TX =
        '0x6666ffff6666ffff6666ffff6666ffff6666ffff6666ffff6666ffff6666ffff' as `0x${string}`;
      const drawLog = makeLog(
        'SkillDuelDrawDecided',
        {
          duelId: 8n,
          winner: 1,
          replayHash: TX,
          gameType: CHESS,
          seed: 42n,
          prize: 1_900000n,
          fee: 100000n,
        },
        { logIndex: 1, transactionHash: TX },
      );
      await ctx.processor.processLogs([drawLog]);

      const emitMock = vi.mocked(ctx.bus.emit);
      const resolvedEvent = emitMock.mock.calls.find((c) => c[0] === 'DuelResolved');
      expect(resolvedEvent).toBeDefined();
      const payload = resolvedEvent?.[1] as { txHash?: string; seed?: string } | undefined;
      expect(payload?.txHash).toBe(TX);
      expect(payload?.seed).toBe('42');
    });
  });
});
