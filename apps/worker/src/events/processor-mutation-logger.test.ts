/**
 * EventProcessor mutation coverage — round 3 wideLogger + bus-undefined paths.
 *
 * Verifies wideLogger.balanceChanged receives real txHash (not empty string
 * from `?? ''` mutation), and that bus-undefined defensive paths complete
 * without triggering process_log_failed error logs.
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

function makeLog(
  eventName: string,
  args: Record<string, unknown>,
  overrides?: Partial<Log>,
): Log {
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
      | 'SkillDuelDraw',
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
    readContract: vi.fn().mockResolvedValue([
      PLAYER1,
      PLAYER2,
      1_000_000n,
      0,
      1,
      1,
      100n,
      vrfHash,
    ]),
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

describe('EventProcessor mutation coverage — logger', () => {
  beforeEach(async () => {
    const { wideLogger } = await import('../infra/wide-logger.js');
    vi.mocked(wideLogger.balanceChanged).mockClear();
    vi.mocked(wideLogger.operatorTx).mockClear();
  });

  // ─── Round 3: wideLogger txHash assertions ──────────────────────────

  describe('round 3 — wideLogger.balanceChanged includes real txHash', () => {
    /**
     * MK-P-27 — kill L450 LogicalOperator: `log.transactionHash ?? ''` in
     * wideLogger.balanceChanged inside handleDeposited.
     */
    it('Deposited wideLogger.balanceChanged receives real txHash (kills L450)', async () => {
      const ctx = createTestContext();
      const TX =
        '0xaabb000000000000000000000000000000000000000000000000000000000001' as `0x${string}`;
      const log = makeLog(
        'Deposited',
        { player: PLAYER1, amount: 5_000_000n },
        { transactionHash: TX },
      );
      await ctx.processor.processLogs([log]);

      const { wideLogger } = await import('../infra/wide-logger.js');
      const balanceMock = vi.mocked(wideLogger.balanceChanged);
      expect(balanceMock).toHaveBeenCalled();
      const arg = balanceMock.mock.calls[0]?.[0] as
        | { txHash?: string; type?: string }
        | undefined;
      expect(arg?.type).toBe('deposit');
      expect(arg?.txHash).toBe(TX);
    });

    /**
     * MK-P-28 — kill L477 LogicalOperator on Withdrawn wideLogger.
     */
    it('Withdrawn wideLogger.balanceChanged receives real txHash (kills L477)', async () => {
      const ctx = createTestContext();
      const TX =
        '0xaabb000000000000000000000000000000000000000000000000000000000002' as `0x${string}`;
      const log = makeLog(
        'Withdrawn',
        { player: PLAYER1, amount: 1_000_000n },
        { transactionHash: TX },
      );
      await ctx.processor.processLogs([log]);

      const { wideLogger } = await import('../infra/wide-logger.js');
      const balanceMock = vi.mocked(wideLogger.balanceChanged);
      expect(balanceMock).toHaveBeenCalled();
      const arg = balanceMock.mock.calls[0]?.[0] as
        | { txHash?: string; type?: string }
        | undefined;
      expect(arg?.type).toBe('withdrawal');
      expect(arg?.txHash).toBe(TX);
    });
  });

  // ─── Round 3: bus-undefined defensive paths ──────────────────────────

  describe('round 3 — bus undefined paths complete without per-log error', () => {
    /**
     * MK-P-29 — kill bus?.emit OptionalChaining mutations across handlers.
     * If `?.` is removed, `undefined.emit(...)` throws. processLog's catch
     * captures the error and logs `events:process_log_failed`. We assert
     * NO such log fires when bus is undefined (the optional chain holds).
     */
    it('handlers with bus=undefined do NOT trigger process_log_failed log', async () => {
      const duelState = new DuelStateManager();
      const sessions = makeSessions();
      const matchmaking = new MatchmakingQueue();
      const dm = makeDeliveryManager();
      const publicClient = makePublicClient();
      // bus undefined
      const processor = new EventProcessor(
        duelState,
        sessions,
        matchmaking,
        undefined,
        publicClient as unknown as import('viem').PublicClient,
        VAULT,
        dm,
      );

      const { logger } = await import('../logger.js');
      const errorMock = vi.mocked(logger.error);
      errorMock.mockClear();

      // Run a sequence that hits every handler with `bus?.emit`
      const TX_BASE = '0xaaaa00000000000000000000000000000000000000000000000000000000';
      const createdLog = makeLog(
        'DuelCreated',
        {
          duelId: 1n,
          player1: PLAYER1,
          player2: PLAYER2,
          gameType: COIN_FLIP,
          tierId: 1,
          entryAmount: 1_000_000n,
        },
        { transactionHash: (TX_BASE + '01') as `0x${string}` },
      );
      const resolvedLog = makeLog(
        'DuelResolved',
        {
          duelId: 1n,
          winner: PLAYER1.toLowerCase(),
          seed: 1n,
          gameType: COIN_FLIP,
          prize: 1_900_000n,
          fee: 100_000n,
        },
        { logIndex: 1, transactionHash: (TX_BASE + '02') as `0x${string}` },
      );
      const cancelledLog = makeLog(
        'DuelCancelled',
        { duelId: 99n },
        { logIndex: 2, transactionHash: (TX_BASE + '03') as `0x${string}` },
      );
      const depositedLog = makeLog(
        'Deposited',
        { player: PLAYER1, amount: 5_000_000n },
        { logIndex: 3, transactionHash: (TX_BASE + '04') as `0x${string}` },
      );
      const withdrawnLog = makeLog(
        'Withdrawn',
        { player: PLAYER1, amount: 1_000_000n },
        { logIndex: 4, transactionHash: (TX_BASE + '05') as `0x${string}` },
      );

      await processor.processLogs([
        createdLog,
        resolvedLog,
        cancelledLog,
        depositedLog,
        withdrawnLog,
      ]);

      // CRITICAL: with bus undefined and the `?.` chain intact, NO log
      // should fire as 'events:process_log_failed'.
      const failedLogs = errorMock.mock.calls.filter(
        (c) => c[0] === 'events:process_log_failed',
      );
      expect(failedLogs.length).toBe(0);
    });
  });
});
