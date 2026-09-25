/**
 * EventProcessor mutation coverage — round 2 SkillDuelResolved winner + cleanup.
 *
 * Round 2 SkillDuelResolved winner identification (mirrors DuelResolved logic,
 * L510 EqualityOperator) and processedEvents map cleanup boundary when the
 * dedup set exceeds MAX_PROCESSED_EVENTS.
 *
 * Split from the original 1787 LoC processor-mutation-coverage.test.ts (PR-B3).
 * Round 2 bus emission tests live in processor-mutation-bus.test.ts.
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
  return { emit: vi.fn(), on: vi.fn(), off: vi.fn() } as unknown as TypedEventBus;
}

function makePublicClient() {
  return {
    readContract: vi
      .fn()
      .mockResolvedValue([
        PLAYER1,
        PLAYER2,
        1_000_000n,
        0,
        1,
        1,
        100n,
        '0x0000000000000000000000000000000000000000000000000000000000000000',
      ]),
  };
}

interface TestContext {
  duelState: DuelStateManager;
  sessions: SessionManager;
  matchmaking: MatchmakingQueue;
  bus: TypedEventBus;
  deliveryManager: DeliveryManager;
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

  return { duelState, sessions, matchmaking, bus, deliveryManager, processor };
}

describe('EventProcessor mutation coverage — round 2 extras', () => {
  // ─── SkillDuelResolved winner detection ─────────────────────────────

  describe('round 2 — SkillDuelResolved winner identification', () => {
    /**
     * MK-P-25 — L510 EqualityOperator on `duel.player1 === winner`
     * inside handleSkillDuelResolved (mirrors DuelResolved logic).
     */
    it('SkillDuelResolved player1 wins → loser=player2 (kills L510)', async () => {
      const ctx = createTestContext();
      const createdLog = makeLog('DuelCreated', {
        duelId: 10n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: CHESS,
        tierId: 1,
        entryAmount: 1_000_000n,
      });
      await ctx.processor.processLogs([createdLog]);

      const resolvedLog = makeLog(
        'SkillDuelResolved',
        {
          duelId: 10n,
          winner: PLAYER1.toLowerCase(),
          replayHash:
            '0xabcd000000000000000000000000000000000000000000000000000000000001' as `0x${string}`,
          gameType: CHESS,
          prize: 1_900_000n,
          fee: 100_000n,
        },
        { logIndex: 1 },
      );
      await ctx.processor.processLogs([resolvedLog]);

      const emitMock = vi.mocked(ctx.bus.emit);
      const event = emitMock.mock.calls.find((c) => c[0] === 'DuelResolved');
      const payload = event?.[1] as { winner?: string; loser?: string } | undefined;
      expect(payload?.winner).toBe(PLAYER1.toLowerCase());
      expect(payload?.loser).toBe(PLAYER2.toLowerCase());
    });

    it('SkillDuelResolved player2 wins → loser=player1 (kills L510 inverse)', async () => {
      const ctx = createTestContext();
      const createdLog = makeLog('DuelCreated', {
        duelId: 11n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: CHESS,
        tierId: 1,
        entryAmount: 1_000_000n,
      });
      await ctx.processor.processLogs([createdLog]);

      const resolvedLog = makeLog(
        'SkillDuelResolved',
        {
          duelId: 11n,
          winner: PLAYER2.toLowerCase(),
          replayHash:
            '0xabcd000000000000000000000000000000000000000000000000000000000002' as `0x${string}`,
          gameType: CHESS,
          prize: 1_900_000n,
          fee: 100_000n,
        },
        { logIndex: 1 },
      );
      await ctx.processor.processLogs([resolvedLog]);

      const emitMock = vi.mocked(ctx.bus.emit);
      const event = emitMock.mock.calls.find((c) => c[0] === 'DuelResolved');
      const payload = event?.[1] as { winner?: string; loser?: string } | undefined;
      expect(payload?.winner).toBe(PLAYER2.toLowerCase());
      expect(payload?.loser).toBe(PLAYER1.toLowerCase());
    });
  });

  // ─── processedEvents cleanup boundary ───────────────────────────────

  describe('round 2 — processedEvents cleanup boundary', () => {
    /**
     * MK-P-26 — L88 EqualityOperator on `size > MAX_PROCESSED_EVENTS`.
     * Verifies that events ARE processed correctly even when the dedup
     * set exceeds the threshold (cleanup happens but processing continues).
     */
    it('processes events even when dedup set exceeds MAX (cleanup happens)', async () => {
      const ctx = createTestContext();
      const COUNT = 50;
      for (let i = 0; i < COUNT; i++) {
        const log = makeLog(
          'Deposited',
          { player: PLAYER1, amount: BigInt(i + 1) },
          {
            logIndex: i,
            transactionHash: `0x${i.toString(16).padStart(64, '0')}` as `0x${string}`,
          },
        );
        await ctx.processor.processLogs([log]);
      }

      const emitMock = vi.mocked(ctx.bus.emit);
      const balanceCalls = emitMock.mock.calls.filter((c) => c[0] === 'BalanceChanged');
      expect(balanceCalls.length).toBe(COUNT);
    });
  });
});
