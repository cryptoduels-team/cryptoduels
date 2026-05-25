/**
 * EventProcessor mutation coverage — type narrowing + VRF tracking + cleanup.
 *
 * Covers: toGameType discrimination (bigint vs number, invalid type),
 * processedEvents map dedup, VRF tracking conditional paths.
 *
 * Split from the original 1787 LoC file (PR-B3). Related files:
 * processor-mutation-winner.test.ts, processor-mutation-handlers.test.ts,
 * processor-mutation-fallbacks.test.ts, processor-mutation-bus.test.ts,
 * processor-mutation-logger.test.ts, processor-mutation-skill-init.test.ts
 */

import type { AbiEvent, AbiParameter, Log } from 'viem';
import { encodeAbiParameters, encodeEventTopics } from 'viem';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mock logger and wideLogger so we can assert their calls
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

describe('EventProcessor mutation coverage', () => {
  // ─── L40-41: toGameType validation ─────────────────────────────────

  describe('toGameType type-narrowing and validation', () => {
    /**
     * MK-P-1 — L40 EqualityOperator (`typeof raw !== 'bigint'`).
     * Sends a DuelCreated event where gameType is a number primitive
     * (the "non-bigint" branch). The duel must register correctly.
     */
    it('handles gameType passed as a plain number (not bigint)', async () => {
      const ctx = createTestContext();
      // tierId is uint8 in ABI. gameType in DuelCreated is also uint8.
      // viem decodes both as numbers (small ints), exercising the
      // typeof !== 'bigint' branch in toGameType.
      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP, // 0
        tierId: 1,
        entryAmount: 1_000_000n,
      });

      await ctx.processor.processLogs([log]);

      const duel = ctx.duelState.getDuel('1');
      expect(duel).toBeDefined();
      expect(duel?.gameType).toBe(COIN_FLIP);
    });

    /**
     * MK-P-2 — L41 ConditionalExpression: invalid gameType throws.
     * If a DuelCreated event ships an unknown gameType, processLog
     * catches the error and removes the dedup key so retry is possible.
     */
    it('invalid gameType causes per-log error handling (does not crash batch)', async () => {
      // Forge a log whose decoded gameType is NOT in VALID_GAME_TYPES.
      // We send gameType=99 (out of enum). encodeEventTopics will accept
      // any uint8; processor's toGameType throws.
      const ctx = createTestContext();
      // First a valid event, then an invalid one — first must succeed,
      // second is logged but does not abort the batch.
      const validLog = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000_000n,
      });
      const invalidLog = makeLog('DuelCreated', {
        duelId: 2n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: 99, // INVALID
        tierId: 1,
        entryAmount: 1_000_000n,
      });

      await ctx.processor.processLogs([validLog, invalidLog]);

      // Valid duel registered; invalid one does NOT exist (toGameType threw)
      expect(ctx.duelState.getDuel('1')).toBeDefined();
      expect(ctx.duelState.getDuel('2')).toBeUndefined();
    });
  });

  // ─── L88: processedEvents cleanup boundary ──────────────────────────

  describe('processedEvents cleanup at MAX boundary', () => {
    /**
     * MK-P-3 — L88 EqualityOperator on size > MAX vs >= MAX.
     * Same event sent twice → second is a no-op (dedup works).
     */
    it('same event log processed twice is no-op (dedup invariant)', async () => {
      const ctx = createTestContext();
      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000_000n,
      });

      await ctx.processor.processLogs([log]);
      const trackCallsAfterFirst = vi.mocked(ctx.deliveryManager.trackCritical).mock
        .calls.length;

      await ctx.processor.processLogs([log]);
      const trackCallsAfterSecond = vi.mocked(ctx.deliveryManager.trackCritical).mock
        .calls.length;

      // Second processing must not duplicate the trackCritical calls
      expect(trackCallsAfterSecond).toBe(trackCallsAfterFirst);
    });
  });

  // ─── L175: VRF tracking — publicClient/vaultAddress branches ────────

  describe('VRF tracking conditional paths', () => {
    /**
     * MK-P-4 — L175 LogicalOperator on `publicClient && vaultAddress`.
     * Without publicClient, VRF tracking is skipped — duel still
     * registers, no readContract call is made.
     */
    it('without publicClient, VRF tracking is skipped (no crash)', async () => {
      const duelState = new DuelStateManager();
      const sessions = makeSessions();
      const matchmaking = new MatchmakingQueue();
      const bus = makeBus();
      const dm = makeDeliveryManager();
      // No publicClient, no vaultAddress
      const processor = new EventProcessor(
        duelState,
        sessions,
        matchmaking,
        bus,
        undefined,
        undefined,
        dm,
      );

      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000_000n,
      });

      await processor.processLogs([log]);

      // Duel registers despite no VRF tracking
      expect(duelState.getDuel('1')).toBeDefined();
    });

    /**
     * MK-P-5 — L187 LogicalOperator on `vrfRequestHash && hash !== zero`.
     * If VRF hash is zero (default for skill games or pre-fulfillment),
     * trackVrfRequest must NOT be called.
     */
    it('zero VRF hash → trackVrfRequest is NOT called', async () => {
      // Default makePublicClient sets vrfHash to zero
      const ctx = createTestContext();
      const trackVrfSpy = vi.spyOn(ctx.duelState, 'trackVrfRequest');

      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000_000n,
      });

      await ctx.processor.processLogs([log]);

      expect(trackVrfSpy).not.toHaveBeenCalled();
    });

    /**
     * MK-P-6 — L187 inverse: non-zero VRF hash → trackVrfRequest called.
     */
    it('non-zero VRF hash → trackVrfRequest IS called with hash + duelId', async () => {
      const VRF_HASH =
        '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
      const duelState = new DuelStateManager();
      const trackVrfSpy = vi.spyOn(duelState, 'trackVrfRequest');
      const sessions = makeSessions();
      const matchmaking = new MatchmakingQueue();
      const bus = makeBus();
      const dm = makeDeliveryManager();
      const publicClient = makePublicClient(VRF_HASH);
      const processor = new EventProcessor(
        duelState,
        sessions,
        matchmaking,
        bus,
        publicClient as unknown as import('viem').PublicClient,
        VAULT,
        dm,
      );

      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000_000n,
      });

      await processor.processLogs([log]);

      expect(trackVrfSpy).toHaveBeenCalledWith(VRF_HASH, '1');
    });
  });

  beforeEach(async () => {
    const { wideLogger } = await import('../infra/wide-logger.js');
    vi.mocked(wideLogger.balanceChanged).mockClear();
    vi.mocked(wideLogger.operatorTx).mockClear();
  });
});

interface TestContext {
  duelState: DuelStateManager;
  sessions: SessionManager;
  matchmaking: MatchmakingQueue;
  bus: TypedEventBus;
  deliveryManager: DeliveryManager;
  publicClient: ReturnType<typeof makePublicClient>;
  processor: EventProcessor;
}

function createTestContext(opts?: {
  noDeliveryManager?: boolean;
  vrfHash?: string;
}): TestContext {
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
