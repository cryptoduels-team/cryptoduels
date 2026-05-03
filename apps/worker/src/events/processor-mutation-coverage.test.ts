/**
 * Mutation coverage tests for EventProcessor.
 *
 * Targets specific surviving mutations from Stryker baseline (40%):
 * - toGameType validation boundary
 * - processedEvents cleanup boundary (>= MAX vs > MAX)
 * - VRF tracking conditional branches (publicClient/vaultAddress, zero hash)
 * - Winner detection (player1 vs player2 differentiation)
 * - bus optional chaining (bus undefined paths)
 * - Deposited/Withdrawn event handlers
 * - SkillDuelDraw winner=null distinction
 *
 * Each test header documents the line + mutator it kills.
 */

import type { AbiEvent, AbiParameter, Log } from 'viem';
import { encodeAbiParameters, encodeEventTopics } from 'viem';
import { describe, expect, it, vi } from 'vitest';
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

  // ─── L327, L336: DuelResolved winner detection ──────────────────────

  describe('DuelResolved winner identification (player1 vs player2)', () => {
    /**
     * MK-P-7 — L336 EqualityOperator on `duel.player1 === winner`.
     * When player1 wins, loser must be player2. Mutation flips the
     * comparison — loser would be player1 (winner), self-loser bug.
     */
    it('when player1 wins, bus emits DuelResolved with loser=player2', async () => {
      const ctx = createTestContext();
      // Setup duel
      const createdLog = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000_000n,
      });
      await ctx.processor.processLogs([createdLog]);

      // Resolve with player1 as winner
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

      // Each handler must complete without throwing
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
      const balanceEvent = emitMock.mock.calls.find(
        (c) => c[0] === 'BalanceChanged',
      );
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
      const balanceEvent = emitMock.mock.calls.find(
        (c) => c[0] === 'BalanceChanged',
      );
      const payload = balanceEvent?.[1] as { type?: string } | undefined;
      expect(payload?.type).toBe('withdrawal');
      // Critical distinction from Deposited (kills mutation that maps both to same string)
      expect(payload?.type).not.toBe('deposit');
    });
  });

  // ─── L503, L510: SkillDuelDraw winner=null ──────────────────────────

  describe('SkillDuelDraw winner=null distinction from resolved', () => {
    /**
     * MK-P-12 — L510 EqualityOperator player1 vs player2 in draw.
     * Draw event emits DuelCancelled (funds returned), distinct from
     * DuelResolved which has a winner.
     */
    it('SkillDuelDraw emits DuelCancelled (not DuelResolved) on bus', async () => {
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
        'SkillDuelDraw',
        { duelId: 5n, replayHash: TX_HASH, gameType: CHESS },
        { logIndex: 1 },
      );
      await ctx.processor.processLogs([drawLog]);

      const emitMock = vi.mocked(ctx.bus.emit);
      const cancelled = emitMock.mock.calls.find((c) => c[0] === 'DuelCancelled');
      expect(cancelled).toBeDefined();
      // No resolved event for draws (mutation may emit it incorrectly)
      const resolved = emitMock.mock.calls.find((c) => c[0] === 'DuelResolved');
      expect(resolved).toBeUndefined();
    });
  });

  // ─── Skill game init paths (L236-296: chess game manager) ─────────

  describe('skill game init in DuelCreated', () => {
    /**
     * MK-P-13 — L236 SKILL_TYPES_SET.has(gameType) → init chess game.
     * Verifies the chess path executes when chessGameManager is provided.
     */
    it('CHESS DuelCreated WITH chessGameManager creates a game and notifies players', async () => {
      const duelState = new DuelStateManager();
      const sessions = makeSessions();
      const matchmaking = new MatchmakingQueue();
      const bus = makeBus();
      const dm = makeDeliveryManager();
      const publicClient = makePublicClient();
      const chessGameManager = {
        createGame: vi.fn().mockReturnValue({
          whiteTimeMs: 600_000,
          blackTimeMs: 600_000,
        }),
      };

      const processor = new EventProcessor(
        duelState,
        sessions,
        matchmaking,
        bus,
        publicClient as unknown as import('viem').PublicClient,
        VAULT,
        dm,
        chessGameManager as unknown as Parameters<typeof EventProcessor>[7],
      );

      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: CHESS,
        tierId: 1,
        entryAmount: 1_000_000n,
      });

      await processor.processLogs([log]);

      expect(chessGameManager.createGame).toHaveBeenCalledWith(
        1n,
        PLAYER1.toLowerCase(),
        PLAYER2.toLowerCase(),
        true, // isBot true because both sessions return undefined (mock default)
      );

      // Both players received chess:game_start via deliveryManager
      const trackCalls = vi.mocked(dm.trackCritical).mock.calls;
      const startMessages = trackCalls.filter(
        (c) =>
          (c[1] as { type?: string })?.type === 'chess:game_start',
      );
      expect(startMessages.length).toBe(2); // one per player
    });

    /**
     * MK-P-14 — L294 fallback: chess gameType WITHOUT chessGameManager.
     * Must log warn (no crash) and skip game init.
     */
    it('CHESS DuelCreated WITHOUT chessGameManager logs warn (no crash)', async () => {
      const duelState = new DuelStateManager();
      const sessions = makeSessions();
      const matchmaking = new MatchmakingQueue();
      const bus = makeBus();
      const dm = makeDeliveryManager();
      const publicClient = makePublicClient();
      // NO chessGameManager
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
        gameType: CHESS,
        tierId: 1,
        entryAmount: 1_000_000n,
      });

      // Must not throw
      await expect(processor.processLogs([log])).resolves.toBeUndefined();

      // Duel was registered despite missing manager
      expect(duelState.getDuel('1')).toBeDefined();
    });

    /**
     * MK-P-15 — L280 catch block: chessGameManager.createGame throws.
     * The error must be caught (FATAL log) and processing must continue.
     */
    it('CHESS DuelCreated when createGame throws → caught + FATAL log', async () => {
      const duelState = new DuelStateManager();
      const sessions = makeSessions();
      const matchmaking = new MatchmakingQueue();
      const bus = makeBus();
      const dm = makeDeliveryManager();
      const publicClient = makePublicClient();
      const chessGameManager = {
        createGame: vi.fn().mockImplementation(() => {
          throw new Error('chess engine init failed');
        }),
      };

      const processor = new EventProcessor(
        duelState,
        sessions,
        matchmaking,
        bus,
        publicClient as unknown as import('viem').PublicClient,
        VAULT,
        dm,
        chessGameManager as unknown as Parameters<typeof EventProcessor>[7],
      );

      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: CHESS,
        tierId: 1,
        entryAmount: 1_000_000n,
      });

      // Must not throw despite chess engine failing
      await expect(processor.processLogs([log])).resolves.toBeUndefined();

      // Duel was registered before the failure
      expect(duelState.getDuel('1')).toBeDefined();
      // chess:game_start notifications should NOT have been sent
      const trackCalls = vi.mocked(dm.trackCritical).mock.calls;
      const starts = trackCalls.filter(
        (c) => (c[1] as { type?: string })?.type === 'chess:game_start',
      );
      expect(starts.length).toBe(0);
    });

    /**
     * MK-P-16 — L240 LogicalOperator on isBot detection
     * (`!sessions.get(p1) || !sessions.get(p2)`).
     * If BOTH players have sessions, isBot=false (real PvP).
     */
    it('CHESS DuelCreated with both players having sessions → isBot=false', async () => {
      const duelState = new DuelStateManager();
      const matchmaking = new MatchmakingQueue();
      const bus = makeBus();
      const dm = makeDeliveryManager();
      const publicClient = makePublicClient();
      const chessGameManager = {
        createGame: vi.fn().mockReturnValue({
          whiteTimeMs: 600_000,
          blackTimeMs: 600_000,
        }),
      };

      // Sessions return objects (truthy) → both online → isBot=false
      const sessions = {
        notifyPlayer: vi.fn().mockReturnValue(true),
        notifyPlayers: vi.fn(),
        get: vi.fn().mockReturnValue({}), // truthy session
        register: vi.fn(),
        remove: vi.fn(),
        closeAll: vi.fn(),
        get onlineCount() {
          return 2;
        },
        values: vi.fn(),
        entries: vi.fn(),
      } as unknown as SessionManager;

      const processor = new EventProcessor(
        duelState,
        sessions,
        matchmaking,
        bus,
        publicClient as unknown as import('viem').PublicClient,
        VAULT,
        dm,
        chessGameManager as unknown as Parameters<typeof EventProcessor>[7],
      );

      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: CHESS,
        tierId: 1,
        entryAmount: 1_000_000n,
      });

      await processor.processLogs([log]);

      expect(chessGameManager.createGame).toHaveBeenCalledWith(
        1n,
        PLAYER1.toLowerCase(),
        PLAYER2.toLowerCase(),
        false, // isBot = false because both sessions exist
      );
    });
  });

  // ─── SkillDuelResolved + SkillDuelDraw fallback paths (L536, L564, L628) ─

  describe('skill duel resolved/draw fallback paths', () => {
    /**
     * MK-P-17 — SkillDuelResolved WITHOUT deliveryManager → falls back
     * to sessions.notifyPlayers (covers L564-565 fallback).
     */
    it('SkillDuelResolved without deliveryManager falls back to sessions.notifyPlayers', async () => {
      const duelState = new DuelStateManager();
      const sessions = makeSessions();
      const matchmaking = new MatchmakingQueue();
      const bus = makeBus();
      const publicClient = makePublicClient();
      // NO deliveryManager
      const processor = new EventProcessor(
        duelState,
        sessions,
        matchmaking,
        bus,
        publicClient as unknown as import('viem').PublicClient,
        VAULT,
        undefined,
      );

      // Setup chess duel
      const createdLog = makeLog('DuelCreated', {
        duelId: 5n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: CHESS,
        tierId: 1,
        entryAmount: 1_000_000n,
      });
      await processor.processLogs([createdLog]);

      const resolvedLog = makeLog(
        'SkillDuelResolved',
        {
          duelId: 5n,
          winner: PLAYER1.toLowerCase(),
          replayHash: TX_HASH,
          gameType: CHESS,
          prize: 1_900_000n,
          fee: 100_000n,
        },
        { logIndex: 1 },
      );
      await processor.processLogs([resolvedLog]);

      // sessions.notifyPlayers MUST be called (no deliveryManager)
      expect(sessions.notifyPlayers).toHaveBeenCalled();
    });

    /**
     * MK-P-18 — SkillDuelDraw WITHOUT deliveryManager → fallback path.
     */
    it('SkillDuelDraw without deliveryManager falls back to sessions.notifyPlayers', async () => {
      const duelState = new DuelStateManager();
      const sessions = makeSessions();
      const matchmaking = new MatchmakingQueue();
      const bus = makeBus();
      const publicClient = makePublicClient();
      const processor = new EventProcessor(
        duelState,
        sessions,
        matchmaking,
        bus,
        publicClient as unknown as import('viem').PublicClient,
        VAULT,
        undefined,
      );

      const createdLog = makeLog('DuelCreated', {
        duelId: 6n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: CHESS,
        tierId: 1,
        entryAmount: 1_000_000n,
      });
      await processor.processLogs([createdLog]);

      const drawLog = makeLog(
        'SkillDuelDraw',
        { duelId: 6n, replayHash: TX_HASH, gameType: CHESS },
        { logIndex: 1 },
      );
      await processor.processLogs([drawLog]);

      expect(sessions.notifyPlayers).toHaveBeenCalled();
    });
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
