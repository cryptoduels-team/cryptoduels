/**
 * EventProcessor mutation coverage — round 5 guard paths + skill duel fallbacks.
 *
 * Round 5 guard paths: VRF tracking requires both publicClient AND vaultAddress
 * (partial-deps skip), chess game init guard (chessGameManager present/absent).
 * Skill duel fallbacks: SkillDuelResolved and SkillDuelDrawDecided without
 * deliveryManager fall back to sessions.notifyPlayers.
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

describe('EventProcessor mutation coverage — round 5 guards + skill fallbacks', () => {
  // ─── Round 5: VRF + chess guard ─────────────────────────────────────

  describe('round 5 — VRF tracking when only publicClient or only vault', () => {
    /**
     * MK-P-39 — kill L175 LogicalOperator `&& -> ||`.
     * If only ONE of (publicClient, vaultAddress) is provided, VRF tracking
     * still skipped because BOTH are required.
     */
    it('VRF tracking skipped when only vaultAddress provided (not publicClient)', async () => {
      const duelState = new DuelStateManager();
      const sessions = makeSessions();
      const matchmaking = new MatchmakingQueue();
      const bus = makeBus();
      const dm = makeDeliveryManager();
      const processor = new EventProcessor(
        duelState,
        sessions,
        matchmaking,
        bus,
        undefined,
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

      await expect(processor.processLogs([log])).resolves.toBeUndefined();
      expect(duelState.getDuel('1')).toBeDefined();
    });
  });

  describe('round 5 — chess game init guard (L237 + L240)', () => {
    /**
     * MK-P-40 — kill L237 ConditionalExpression `if (this.chessGameManager)`.
     * When chessGameManager IS provided, createGame must be called.
     */
    it('chess game init: when chessGameManager provided, createGame is called', async () => {
      const duelState = new DuelStateManager();
      const sessions = makeSessions();
      const matchmaking = new MatchmakingQueue();
      const bus = makeBus();
      const dm = makeDeliveryManager();
      const publicClient = makePublicClient();
      const chessGameManager = {
        createGame: vi.fn().mockReturnValue({ whiteTimeMs: 600_000, blackTimeMs: 600_000 }),
      };

      const processor = new EventProcessor(
        duelState,
        sessions,
        matchmaking,
        bus,
        publicClient as unknown as import('viem').PublicClient,
        VAULT,
        dm,
        chessGameManager as unknown as ConstructorParameters<typeof EventProcessor>[7],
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

      expect(chessGameManager.createGame).toHaveBeenCalledTimes(1);
    });
  });

  // ─── Skill duel fallback paths (no deliveryManager) ─────────────────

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

      expect(sessions.notifyPlayers).toHaveBeenCalled();
    });

    /**
     * MK-P-18 — SkillDuelDrawDecided WITHOUT deliveryManager → fallback path.
     */
    it('SkillDuelDrawDecided without deliveryManager falls back to sessions.notifyPlayers', async () => {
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
        'SkillDuelDrawDecided',
        {
          duelId: 6n,
          winner: 1,
          replayHash: TX_HASH,
          gameType: CHESS,
          seed: 42n,
          prize: 1_900_000n,
          fee: 100_000n,
        },
        { logIndex: 1 },
      );
      await processor.processLogs([drawLog]);

      expect(sessions.notifyPlayers).toHaveBeenCalled();
    });
  });
});
