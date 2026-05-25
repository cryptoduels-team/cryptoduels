/**
 * EventProcessor mutation coverage — DuelResolved winner identification + bus optional chaining.
 *
 * Covers: player1/player2 winner discrimination in DuelResolved (L336
 * EqualityOperator mutations) and the bus?.emit OptionalChaining tolerance
 * when bus is undefined across all handlers.
 *
 * Split from the original 1787 LoC processor-mutation-coverage.test.ts (PR-B3).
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

function makePublicClient() {
  return {
    readContract: vi.fn().mockResolvedValue([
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

describe('EventProcessor mutation coverage — winner identification', () => {
  // ─── L327, L336: DuelResolved winner detection ──────────────────────

  describe('DuelResolved winner identification (player1 vs player2)', () => {
    /**
     * MK-P-7 — L336 EqualityOperator on `duel.player1 === winner`.
     * When player1 wins, loser must be player2. Mutation flips the
     * comparison — loser would be player1 (winner), self-loser bug.
     */
    it('when player1 wins, bus emits DuelResolved with loser=player2', async () => {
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

      const resolvedLog = makeLog(
        'DuelResolved',
        {
          duelId: 1n,
          winner: PLAYER1.toLowerCase(),
          seed: 42n,
          gameType: COIN_FLIP,
          prize: 1_900_000n,
          fee: 100_000n,
        },
        { logIndex: 1 },
      );
      await ctx.processor.processLogs([resolvedLog]);

      const emitMock = vi.mocked(ctx.bus.emit);
      const resolvedEvent = emitMock.mock.calls.find((c) => c[0] === 'DuelResolved');
      expect(resolvedEvent).toBeDefined();
      const payload = resolvedEvent?.[1] as
        | { winner?: string; loser?: string }
        | undefined;
      expect(payload?.winner).toBe(PLAYER1.toLowerCase());
      expect(payload?.loser).toBe(PLAYER2.toLowerCase());
    });

    /**
     * MK-P-8 — Same L336 inverse: player2 wins → loser=player1.
     */
    it('when player2 wins, bus emits DuelResolved with loser=player1', async () => {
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

      const resolvedLog = makeLog(
        'DuelResolved',
        {
          duelId: 2n,
          winner: PLAYER2.toLowerCase(),
          seed: 17n,
          gameType: COIN_FLIP,
          prize: 1_900_000n,
          fee: 100_000n,
        },
        { logIndex: 2 },
      );
      await ctx.processor.processLogs([resolvedLog]);

      const emitMock = vi.mocked(ctx.bus.emit);
      const resolvedEvent = emitMock.mock.calls.find((c) => c[0] === 'DuelResolved');
      const payload = resolvedEvent?.[1] as
        | { winner?: string; loser?: string }
        | undefined;
      expect(payload?.winner).toBe(PLAYER2.toLowerCase());
      expect(payload?.loser).toBe(PLAYER1.toLowerCase());
    });
  });

  // ─── L333, L392, L439, L466, L507, L603: bus optional chaining ─────

  describe('bus optional chaining — handlers tolerate missing bus', () => {
    /**
     * MK-P-9 — Various bus?.emit OptionalChaining mutations across handlers.
     * If bus is undefined, no handler must throw.
     */
    it('all handlers tolerate undefined bus (no crash, no emit)', async () => {
      const duelState = new DuelStateManager();
      const sessions = makeSessions();
      const matchmaking = new MatchmakingQueue();
      const dm = makeDeliveryManager();
      const publicClient = makePublicClient();
      const processor = new EventProcessor(
        duelState,
        sessions,
        matchmaking,
        undefined,
        publicClient as unknown as import('viem').PublicClient,
        VAULT,
        dm,
      );

      const createdLog = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000_000n,
      });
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
        { logIndex: 1 },
      );
      const cancelledLog = makeLog(
        'DuelCancelled',
        { duelId: 1n },
        { logIndex: 2 },
      );
      const depositedLog = makeLog(
        'Deposited',
        { player: PLAYER1, amount: 5_000_000n },
        { logIndex: 3 },
      );
      const withdrawnLog = makeLog(
        'Withdrawn',
        { player: PLAYER1, amount: 1_000_000n },
        { logIndex: 4 },
      );

      await expect(
        processor.processLogs([
          createdLog,
          resolvedLog,
          cancelledLog,
          depositedLog,
          withdrawnLog,
        ]),
      ).resolves.toBeUndefined();
    });
  });
});
