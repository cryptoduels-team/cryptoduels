/**
 * EventProcessor mutation coverage — round 4 fallback paths.
 *
 * Round 4 covers degraded paths where deliveryManager is absent (handlers
 * must fall back to direct ws delivery) and the decode-failure catch in
 * processLog (malformed log line resilience).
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

describe('EventProcessor mutation coverage — fallbacks', () => {
  // ─── Round 4: cover no-coverage lines (fallback paths) ─────────────

  describe('round 4 — DuelResolved fallback without deliveryManager', () => {
    /**
     * MK-P-30 — kill L363-365 (sessions.notifyPlayers fallback).
     */
    it('DuelResolved without deliveryManager falls back to sessions.notifyPlayers', async () => {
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

      const createdLog = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000_000n,
      });
      await processor.processLogs([createdLog]);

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
      await processor.processLogs([resolvedLog]);

      expect(sessions.notifyPlayers).toHaveBeenCalled();
      const calls = vi.mocked(sessions.notifyPlayers).mock.calls;
      const resolvedCall = calls.find(
        (c) => (c[1] as { type?: string })?.type === 'duel:resolved',
      );
      expect(resolvedCall).toBeDefined();
    });
  });

  describe('round 4 — DuelCancelled fallback without deliveryManager', () => {
    /**
     * MK-P-31 — kill L416-418 (sessions.notifyPlayers fallback).
     */
    it('DuelCancelled without deliveryManager falls back to sessions.notifyPlayers', async () => {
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
        duelId: 2n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        entryAmount: 1_000_000n,
      });
      await processor.processLogs([createdLog]);

      const cancelledLog = makeLog(
        'DuelCancelled',
        { duelId: 2n },
        { logIndex: 1 },
      );
      await processor.processLogs([cancelledLog]);

      expect(sessions.notifyPlayers).toHaveBeenCalled();
      const calls = vi.mocked(sessions.notifyPlayers).mock.calls;
      const cancelledCall = calls.find(
        (c) => (c[1] as { type?: string })?.type === 'duel:cancelled',
      );
      expect(cancelledCall).toBeDefined();
    });
  });

  describe('round 4 — chess game start fallback without deliveryManager', () => {
    /**
     * MK-P-32 — kill L268 (chess game start sessions.notifyPlayer fallback).
     */
    it('chess game init without deliveryManager uses sessions.notifyPlayer fallback', async () => {
      const duelState = new DuelStateManager();
      const sessions = makeSessions();
      const matchmaking = new MatchmakingQueue();
      const bus = makeBus();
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
        undefined, // no deliveryManager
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

      // Without deliveryManager, sessions.notifyPlayer was called for both players
      // with chess:game_start payload
      const notifyMock = vi.mocked(sessions.notifyPlayer);
      const startCalls = notifyMock.mock.calls.filter(
        (c) => (c[1] as { type?: string })?.type === 'chess:game_start',
      );
      expect(startCalls.length).toBe(2); // one per player
    });
  });

  describe('round 4 — decode failure path (catch in processLog)', () => {
    /**
     * MK-P-33 — kill L68 (catch in processLog), L105 (decode error log).
     */
    it('malformed log topics → decode fails → no crash, no state change', async () => {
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

      // Forge a log with corrupt topics that cannot be decoded
      const corruptLog: Log = {
        address: VAULT,
        blockHash: '0x0000000000000000000000000000000000000000000000000000000000000001',
        blockNumber: 100n,
        data: '0xdeadbeef' as `0x${string}`, // not valid encoding
        logIndex: 0,
        topics: [
          '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
        ],
        transactionHash: TX_HASH,
        transactionIndex: 0,
        removed: false,
      };

      // Must NOT throw
      await expect(processor.processLogs([corruptLog])).resolves.toBeUndefined();

      // No state side-effects
      expect(duelState.getDuel('0')).toBeUndefined();
    });
  });
});
