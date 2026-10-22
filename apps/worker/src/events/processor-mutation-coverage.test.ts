/**
 * EventProcessor mutation-coverage survivors — behavioral invariants pinned.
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

import { GameType } from '@cryptoduels/shared/types/duel';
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
import { EventProcessor, MAX_PROCESSED_EVENTS } from './processor.js';

// The dedup rule lives in ProcessedEvents now; read it through the field that
// holds it rather than the removed Set.
const dedupOf = (processor: EventProcessor) =>
  (
    processor as unknown as {
      processed: { has(tx: string, i: number, r: boolean): boolean; size: number };
    }
  ).processed;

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
     * MK-P-2 — L42/L43 invalid gameType throws AFTER the command handler
     * registered the duel. processLog's catch must remove the dedup key so
     * a corrected replay is possible, and post-validation routing (the
     * instant-game duel:resolving notify) must NOT run.
     */
    it('invalid gameType causes per-log error handling (does not crash batch)', async () => {
      // Forge a log whose decoded gameType is NOT in KNOWN_GAME_TYPE_VALUES.
      // We send gameType=99 (out of enum). encodeEventTopics will accept
      // any uint8; processor's toGameType throws.
      const ctx = createTestContext();
      const validLog = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000_000n,
      });
      // Distinct logIndex: same TX_HASH would otherwise make the dedup key
      // collide with validLog and the invalid path would never execute.
      const invalidLog = makeLog(
        'DuelCreated',
        {
          duelId: 2n,
          player1: PLAYER1,
          player2: PLAYER2,
          gameType: 99, // INVALID
          tierId: 1,
          entryAmount: 1_000_000n,
        },
        { logIndex: 5 },
      );

      await ctx.processor.processLogs([validLog, invalidLog]);

      // Contract change (R3b): toGameType validation now runs BEFORE the
      // command handler mutates state — the invalid duel is never registered,
      // its dedup key is released by processLogs, and the event retries on
      // the next poll. Only the valid duel exists in state.
      expect(ctx.duelState.getDuel('1')).toBeDefined();
      expect(ctx.duelState.getDuel('2')).toBeUndefined();

      // The invalid duel must NOT leak into instant-game routing.
      const resolving = vi
        .mocked(ctx.sessions.notifyPlayers)
        .mock.calls.filter(
          (c) =>
            (c[1] as { type?: string })?.type === 'duel:resolving' &&
            (c[1] as { payload?: { duelId?: string } }).payload?.duelId === '2',
        );
      expect(resolving).toHaveLength(0);

      // Failed event: error logged and dedup key removed for retry;
      // the successful event keeps its key.
      const { logger } = await import('../logger.js');
      expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
        'events:process_log_failed',
        expect.objectContaining({ logIndex: 5 }),
      );
      // The failed delivery was released for retry; the successful one keeps its claim.
      expect(dedupOf(ctx.processor).has(TX_HASH, 5, false)).toBe(false);
      expect(dedupOf(ctx.processor).has(TX_HASH, 0, false)).toBe(true);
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
      const trackCallsAfterFirst = vi.mocked(ctx.deliveryManager.trackCritical).mock.calls.length;

      await ctx.processor.processLogs([log]);
      const trackCallsAfterSecond = vi.mocked(ctx.deliveryManager.trackCritical).mock.calls.length;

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
      const VRF_HASH = '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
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

  // ─── Stryker campaign round: processor.ts survivors (62.96% baseline) ───

  function duelArgs(duelId: bigint, gameType: number) {
    return {
      duelId,
      player1: PLAYER1,
      player2: PLAYER2,
      gameType,
      tierId: 1,
      entryAmount: 1_000_000n,
    };
  }

  describe('instant-game notify contract + txHash propagation (L206, L245)', () => {
    /**
     * MK-P-7 — L245 ArrayDeclaration [player1, player2] → [] and
     * L206 LogicalOperator `log.transactionHash ?? ''` → `&& ''`.
     * Coin-flip duels must notify BOTH players with duel:resolving and the
     * DuelCreated domain event must carry the real txHash. Also pins the
     * defensive receipt-check warn (catch of a failing RPC receipt lookup).
     */
    it('coin-flip DuelCreated notifies both players and propagates the real txHash', async () => {
      const ctx = createTestContext();
      const { logger } = await import('../logger.js');
      vi.mocked(logger.warn).mockClear();

      await ctx.processor.processLogs([makeLog('DuelCreated', duelArgs(1n, COIN_FLIP))]);

      const resolving = vi
        .mocked(ctx.sessions.notifyPlayers)
        .mock.calls.filter((c) => (c[1] as { type?: string })?.type === 'duel:resolving');
      expect(resolving).toHaveLength(1);
      expect(resolving[0][0]).toEqual([PLAYER1, PLAYER2]);

      const created = vi.mocked(ctx.bus.emit).mock.calls.filter((c) => c[0] === 'DuelCreated');
      expect(created).toHaveLength(1);
      expect((created[0][1] as { txHash?: string }).txHash).toBe(TX_HASH);

      // The ctx publicClient has no getTransactionReceipt: the batch check
      // must fall into the defensive catch and warn.
      expect(
        vi.mocked(logger.warn).mock.calls.filter((c) => c[0] === 'events:receipt_check_failed'),
      ).toHaveLength(1);
    });
  });

  describe('skill game routing (L225-L242)', () => {
    /**
     * MK-P-8 — L225 ConditionalExpression → "true" and L232
     * CallExpression (skill_game_no_manager warn) → ";". Without a chess
     * manager the duel must warn — never enter startChessDuel (its internal
     * catch would log a different, misleading FATAL event).
     */
    it('CHESS DuelCreated without a manager warns instead of starting a game', async () => {
      const ctx = createTestContext();
      const { logger } = await import('../logger.js');
      vi.mocked(logger.warn).mockClear();

      await ctx.processor.processLogs([makeLog('DuelCreated', duelArgs(3n, CHESS))]);

      expect(
        vi.mocked(logger.warn).mock.calls.filter((c) => c[0] === 'event:skill_game_no_manager'),
      ).toHaveLength(1);
    });

    /**
     * MK-P-9 — L225 → "false" and L231 BlockStatement → "{}": the chess
     * manager must actually receive createGame when configured.
     */
    it('CHESS DuelCreated with a manager starts the game', async () => {
      const ctx = createTestContext();
      const chessManager = { createGame: vi.fn() };
      const processor = new EventProcessor(
        ctx.duelState,
        ctx.sessions,
        ctx.matchmaking,
        ctx.bus,
        ctx.publicClient as unknown as import('viem').PublicClient,
        VAULT,
        ctx.deliveryManager,
        chessManager as never,
      );

      await processor.processLogs([makeLog('DuelCreated', duelArgs(3n, CHESS))]);

      expect(chessManager.createGame).toHaveBeenCalledWith(3n, PLAYER1, PLAYER2, true);
    });

    /**
     * MK-P-10 — L235 ConditionalExpression → "true" and L242 warn removal,
     * pong mirror of MK-P-8.
     */
    it('PONG DuelCreated without a manager warns instead of starting a game', async () => {
      const ctx = createTestContext();
      const { logger } = await import('../logger.js');
      vi.mocked(logger.warn).mockClear();

      await ctx.processor.processLogs([makeLog('DuelCreated', duelArgs(4n, GameType.PONG))]);

      expect(
        vi.mocked(logger.warn).mock.calls.filter((c) => c[0] === 'event:pong_no_manager'),
      ).toHaveLength(1);
    });

    /**
     * MK-P-11 — L235 → "false" and L241 BlockStatement → "{}": the pong
     * manager must actually receive createGame when configured.
     */
    it('PONG DuelCreated with a manager starts the game', async () => {
      const ctx = createTestContext();
      const pongManager = { createGame: vi.fn() };
      const processor = new EventProcessor(
        ctx.duelState,
        ctx.sessions,
        ctx.matchmaking,
        ctx.bus,
        ctx.publicClient as unknown as import('viem').PublicClient,
        VAULT,
        ctx.deliveryManager,
        undefined,
        pongManager as never,
      );

      await processor.processLogs([makeLog('DuelCreated', duelArgs(4n, GameType.PONG))]);

      expect(pongManager.createGame).toHaveBeenCalledTimes(1);
    });
  });

  describe('receipt verification batch (L81, L88, L117)', () => {
    /**
     * MK-P-12 — L81 MethodExpression drops the `.filter(!!h)` step.
     * Null transactionHashes must be filtered out of the RPC batch (no
     * pointless getTransactionReceipt calls) while the event itself still
     * processes through the per-log txHash guard.
     */
    it('null transactionHash is not sent to getTransactionReceipt but the log still processes', async () => {
      const duelState = new DuelStateManager();
      const sessions = makeSessions();
      const matchmaking = new MatchmakingQueue();
      const bus = makeBus();
      const getTransactionReceipt = vi.fn().mockResolvedValue({ status: 'success' });
      const publicClient = {
        readContract: vi
          .fn()
          .mockResolvedValue([PLAYER1, PLAYER2, 1_000_000n, 0, 1, 1, 100n, '0x'.padEnd(66, '0')]),
        getTransactionReceipt,
      };
      const processor = new EventProcessor(
        duelState,
        sessions,
        matchmaking,
        bus,
        publicClient as unknown as import('viem').PublicClient,
        VAULT,
        makeDeliveryManager(),
      );

      const log = makeLog('DuelCreated', duelArgs(6n, COIN_FLIP), { transactionHash: null });
      await processor.processLogs([log]);

      expect(getTransactionReceipt).not.toHaveBeenCalled();
      expect(duelState.getDuel('6')).toBeDefined();
    });

    /**
     * MK-P-13 — L88 OptionalChaining `receipt?.status` → `receipt.status`
     * and L117 CallExpression (skipping_reverted_tx warn) → ";". An
     * unavailable receipt (undefined) must be treated as unverified-success
     * via the catch — wait, no: undefined status ≠ 'success' → the event is
     * SKIPPED, and the skip is auditable via the warn.
     */
    it('undefined receipt skips the event and warns about the reverted tx', async () => {
      const ctx = createTestContext();
      const publicClient = {
        readContract: vi.fn(),
        getTransactionReceipt: vi.fn().mockResolvedValue(undefined),
      };
      const processor = new EventProcessor(
        ctx.duelState,
        ctx.sessions,
        ctx.matchmaking,
        ctx.bus,
        publicClient as unknown as import('viem').PublicClient,
        VAULT,
        ctx.deliveryManager,
      );
      const { logger } = await import('../logger.js');
      vi.mocked(logger.warn).mockClear();

      await processor.processLogs([makeLog('DuelCreated', duelArgs(7n, COIN_FLIP))]);

      expect(ctx.duelState.getDuel('7')).toBeUndefined();
      expect(
        vi.mocked(logger.warn).mock.calls.filter((c) => c[0] === 'events:skipping_reverted_tx'),
      ).toHaveLength(1);
    });
  });

  describe('decode failure keeps the dedup key (L164-L165)', () => {
    /**
     * MK-P-15 — L164 BlockStatement → "{}" (skips the `return` after a
     * failed decode, crashing into the outer catch which would DELETE the
     * dedup key) and L165 warn removal. A decode failure is not a retryable
     * processing failure: the key stays so the poison log is never re-decoded.
     */
    it('undecodable log is logged once and its dedup key is kept', async () => {
      const ctx = createTestContext();
      const { logger } = await import('../logger.js');
      vi.mocked(logger.warn).mockClear();
      const base = makeLog('DuelCreated', duelArgs(8n, COIN_FLIP), { logIndex: 7 });
      const corrupted = { ...base, data: '0xdeadbeef' as `0x${string}` };

      await ctx.processor.processLogs([corrupted]);
      await ctx.processor.processLogs([corrupted]);

      const decodeWarns = vi
        .mocked(logger.warn)
        .mock.calls.filter((c) => c[0] === 'events:decode_failed');
      expect(decodeWarns).toHaveLength(1);
      expect(dedupOf(ctx.processor).has(TX_HASH, 7, false)).toBe(true);
    });
  });

  describe('dedup eviction checkpoints (L149-L153)', () => {
    /**
     * MK-P-16 — the whole eviction block: L149 ConditionalExpression
     * ("true"/"false") and EqualityOperator (">="/"=<=") mutations,
     * L151 both ArithmeticOperators, the loop body (Block/delete removal).
     * Boundaries: no eviction below MAX; none exactly at MAX; halving on
     * the first insert past MAX. Corrupted (undecodable) logs keep the
     * loop cheap: the key is still recorded before decode.
     */
    it('evicts half the dedup set only past MAX_PROCESSED_EVENTS', async () => {
      const ctx = createTestContext();
      const base = makeLog('DuelCreated', duelArgs(9n, COIN_FLIP), { logIndex: 0 });
      const corrupted = { ...base, data: '0xdead' as `0x${string}` };
      const batch = (from: number, count: number) =>
        Array.from({ length: count }, (_, i) => ({ ...corrupted, logIndex: from + i }));

      await ctx.processor.processLogs(batch(0, 6_000));
      expect(dedupOf(ctx.processor).size).toBe(6_000);

      await ctx.processor.processLogs(batch(6_000, 4_000));
      expect(dedupOf(ctx.processor).size).toBe(MAX_PROCESSED_EVENTS);

      await ctx.processor.processLogs(batch(MAX_PROCESSED_EVENTS, 1));
      expect(dedupOf(ctx.processor).size).toBe(5_000);
    }, 60_000);
  });

  // ─── L142: catch normalization for non-Error throws ─────────────────

  describe('catch normalization for non-Error throws (L142)', () => {
    /**
     * MK-P-41 — L142 ConditionalExpression `err instanceof Error` → "true"
     * would log `err.message` (undefined for a string) instead of String(err).
     * Pins the contract the L44 Stryker-disable note asserts: a non-Error
     * throw from a handler boundary never rethrows out of processLogs, and the
     * failure telemetry carries the stringified thrown value.
     */
    it('non-Error thrown value is stringified into process_log_failed telemetry without rethrowing', async () => {
      const ctx = createTestContext();
      // notifyPlayers is the WS-send boundary the instant-game routing calls
      // last (after the command handler completes), so the throw escapes into
      // processLogs' catch instead of any handler-level inner catch.
      vi.mocked(ctx.sessions.notifyPlayers).mockImplementation(() => {
        throw 'boom-string';
      });
      const { logger } = await import('../logger.js');
      vi.mocked(logger.error).mockClear();

      const log = makeLog('DuelCreated', duelArgs(11n, COIN_FLIP));

      await expect(ctx.processor.processLogs([log])).resolves.toBeUndefined();

      expect(logger.error).toHaveBeenCalledWith(
        'events:process_log_failed',
        expect.objectContaining({
          txHash: TX_HASH,
          logIndex: 0,
          error: 'boom-string',
        }),
      );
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
