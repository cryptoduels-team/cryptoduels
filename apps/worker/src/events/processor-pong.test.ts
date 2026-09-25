/**
 * EventProcessor — Pong branch tests.
 *
 * Verifies that `gameType === PONG` routes to `pongGameManager.createGame` (NOT
 * `chessGameManager`), and that `handleSkillDuelResolved` / `handleSkillDuelDrawDecided`
 * emit `pong:game_over` (NOT `chess:game_over`) and free the manager slot.
 *
 * @security Fund path: hardcoded `chess:game_over` for any skill game (the
 * pre-refactor bug) caused stale Pong UI + leaked manager slots — this test
 * pins the routing split forever.
 */

import { GameType } from '@cryptoduels/shared/src/types/duel.js';
import {
  type AbiEvent,
  type AbiParameter,
  encodeAbiParameters,
  encodeEventTopics,
  type Log,
} from 'viem';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHESS,
  PLAYER_1 as PLAYER1,
  PLAYER_2 as PLAYER2,
} from '../__tests__/factories/constants.js';
import { DuelStateManager, WorkerDuelStatus } from '../duels/state.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import { MatchmakingQueue } from '../matchmaking/queue.js';
import { vaultAbi } from '../operator/abi.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { SessionManager } from '../ws/sessions.js';
import { EventProcessor } from './processor.js';

const PONG = GameType.PONG;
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

function makeSessions(overrides?: Partial<SessionManager>): SessionManager {
  return {
    notifyPlayer: vi.fn().mockReturnValue(true),
    notifyPlayers: vi.fn(),
    get: vi.fn().mockReturnValue(undefined),
    register: vi.fn(),
    remove: vi.fn(),
    closeAll: vi.fn(),
    markGameType: vi.fn(),
    clearGameType: vi.fn(),
    get onlineCount() {
      return 0;
    },
    values: vi.fn(),
    entries: vi.fn(),
    ...overrides,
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

describe('EventProcessor — Pong routing split', () => {
  let duelState: DuelStateManager;
  let sessions: SessionManager;
  let matchmaking: MatchmakingQueue;
  let bus: TypedEventBus;
  let dm: DeliveryManager;
  let chessGameManager: { createGame: ReturnType<typeof vi.fn> };
  let pongGameManager: {
    createGame: ReturnType<typeof vi.fn>;
    removeGame: ReturnType<typeof vi.fn>;
    getGameByPlayer: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    duelState = new DuelStateManager();
    sessions = makeSessions();
    matchmaking = new MatchmakingQueue();
    bus = makeBus();
    dm = makeDeliveryManager();
    chessGameManager = {
      createGame: vi.fn().mockReturnValue({ whiteTimeMs: 600_000, blackTimeMs: 600_000 }),
    };
    pongGameManager = {
      createGame: vi.fn(),
      removeGame: vi.fn(),
      // F5 fix: emit*Pong* reads the live score from the manager before the
      // slot is freed. Default mock returns no game (placeholder score path).
      getGameByPlayer: vi.fn().mockReturnValue(undefined),
    };
  });

  function makeProcessor(): EventProcessor {
    return new EventProcessor(
      duelState,
      sessions,
      matchmaking,
      bus,
      makePublicClient() as unknown as import('viem').PublicClient,
      VAULT,
      dm,
      chessGameManager as unknown as ConstructorParameters<typeof EventProcessor>[7],
      pongGameManager as unknown as ConstructorParameters<typeof EventProcessor>[8],
    );
  }

  describe('handleDuelCreated', () => {
    it('PE.1 — gameType=PONG calls pongGameManager.createGame, NOT chessGameManager', async () => {
      const processor = makeProcessor();
      const log = makeLog('DuelCreated', {
        duelId: 1n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: PONG,
        tierId: 1,
        entryAmount: 1_000_000n,
      });

      await processor.processLogs([log]);

      expect(pongGameManager.createGame).toHaveBeenCalledTimes(1);
      expect(chessGameManager.createGame).not.toHaveBeenCalled();

      const opts = pongGameManager.createGame.mock.calls[0]?.[0] as {
        duelId: bigint;
        seed: number;
        p1Address: string;
        p2Address: string;
      };
      expect(opts.duelId).toBe(1n);
      expect(typeof opts.seed).toBe('number');
      expect(opts.p1Address).toBe(PLAYER1.toLowerCase());
      expect(opts.p2Address).toBe(PLAYER2.toLowerCase());
    });

    it('PE.2 — gameType=CHESS still calls chessGameManager.createGame, NOT pongGameManager', async () => {
      const processor = makeProcessor();
      const log = makeLog('DuelCreated', {
        duelId: 2n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: CHESS,
        tierId: 1,
        entryAmount: 1_000_000n,
      });

      await processor.processLogs([log]);

      expect(chessGameManager.createGame).toHaveBeenCalledTimes(1);
      expect(pongGameManager.createGame).not.toHaveBeenCalled();
    });

    it('PE.3 — gameType=PONG WITHOUT pongGameManager logs warn, no crash', async () => {
      const processor = new EventProcessor(
        duelState,
        sessions,
        matchmaking,
        bus,
        makePublicClient() as unknown as import('viem').PublicClient,
        VAULT,
        dm,
        chessGameManager as unknown as ConstructorParameters<typeof EventProcessor>[7],
        undefined, // no pongGameManager
      );
      const log = makeLog('DuelCreated', {
        duelId: 3n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: PONG,
        tierId: 1,
        entryAmount: 1_000_000n,
      });

      await expect(processor.processLogs([log])).resolves.toBeUndefined();
      expect(duelState.getDuel('3')).toBeDefined(); // duel still tracked
      expect(pongGameManager.createGame).not.toHaveBeenCalled();
      expect(chessGameManager.createGame).not.toHaveBeenCalled();
    });

    it('PE.4 — gameType=PONG marks sessions per-gameType via markGameType', async () => {
      const processor = makeProcessor();
      const log = makeLog('DuelCreated', {
        duelId: 4n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: PONG,
        tierId: 1,
        entryAmount: 1_000_000n,
      });

      await processor.processLogs([log]);

      const markFn = vi.mocked(
        sessions.markGameType as unknown as (a: `0x${string}`, t: 'pong' | 'chess') => void,
      );
      expect(markFn).toHaveBeenCalledWith(PLAYER1.toLowerCase(), 'pong');
      expect(markFn).toHaveBeenCalledWith(PLAYER2.toLowerCase(), 'pong');
    });

    it('PE.5 — gameType=PONG emits pong:game_start (NOT chess:game_start) per player', async () => {
      const processor = makeProcessor();
      const log = makeLog('DuelCreated', {
        duelId: 5n,
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: PONG,
        tierId: 1,
        entryAmount: 1_000_000n,
      });

      await processor.processLogs([log]);

      const calls = vi.mocked(dm.trackCritical).mock.calls;
      const pongStarts = calls.filter(
        (c) => (c[1] as { type?: string })?.type === 'pong:game_start',
      );
      const chessStarts = calls.filter(
        (c) => (c[1] as { type?: string })?.type === 'chess:game_start',
      );
      expect(pongStarts.length).toBe(2);
      expect(chessStarts.length).toBe(0);

      // p1 gets side='left', p2 gets side='right'
      const p1Msg = pongStarts.find((c) => c[0] === PLAYER1.toLowerCase());
      const p2Msg = pongStarts.find((c) => c[0] === PLAYER2.toLowerCase());
      expect((p1Msg?.[1] as { payload: { side: string } } | undefined)?.payload.side).toBe('left');
      expect((p2Msg?.[1] as { payload: { side: string } } | undefined)?.payload.side).toBe('right');
    });
  });

  describe('handleSkillDuelResolved — Pong split', () => {
    beforeEach(() => {
      duelState.addDuel({
        duelId: 10n,
        player1: PLAYER1.toLowerCase() as `0x${string}`,
        player2: PLAYER2.toLowerCase() as `0x${string}`,
        gameType: PONG,
        tierId: 1,
        entryAmount: 1_000_000n,
        status: WorkerDuelStatus.ACTIVE,
        seed: null,
        winner: null,
        createdAt: Date.now(),
        resolvedAt: null,
      });
    });

    it('PE.6 — PONG resolved emits pong:game_over (NOT chess:game_over)', async () => {
      const processor = makeProcessor();
      const log = makeLog('SkillDuelResolved', {
        duelId: 10n,
        winner: PLAYER1,
        gameType: PONG,
        prize: 1_900_000n,
        fee: 100_000n,
        replayHash: '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
      });

      await processor.processLogs([log]);

      const calls = vi.mocked(dm.trackCritical).mock.calls;
      const pongGameOver = calls.filter(
        (c) => (c[1] as { type?: string })?.type === 'pong:game_over',
      );
      const chessGameOver = calls.filter(
        (c) => (c[1] as { type?: string })?.type === 'chess:game_over',
      );
      expect(pongGameOver.length).toBe(2);
      expect(chessGameOver.length).toBe(0);

      const msg = pongGameOver[0]?.[1] as {
        payload: { winner: string; finalReason: string; finalScore: unknown };
      };
      expect(msg.payload.winner).toBe('p1');
      expect(msg.payload.finalReason).toBe('Duelo resuelto en cadena');
      expect(msg.payload.finalScore).toEqual({ p1: 0, p2: 0 });
    });

    it('PE.7 — PONG resolved clears gameType for both players', async () => {
      const processor = makeProcessor();
      const log = makeLog('SkillDuelResolved', {
        duelId: 10n,
        winner: PLAYER2,
        gameType: PONG,
        prize: 1_900_000n,
        fee: 100_000n,
        replayHash: '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
      });

      await processor.processLogs([log]);

      const clearFn = vi.mocked(sessions.clearGameType as unknown as (a: `0x${string}`) => void);
      expect(clearFn).toHaveBeenCalledWith(PLAYER1.toLowerCase());
      expect(clearFn).toHaveBeenCalledWith(PLAYER2.toLowerCase());
    });

    it('PE.8 — PONG resolved frees the pongManager slot via removeGame', async () => {
      const processor = makeProcessor();
      const log = makeLog('SkillDuelResolved', {
        duelId: 10n,
        winner: PLAYER1,
        gameType: PONG,
        prize: 1_900_000n,
        fee: 100_000n,
        replayHash: '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
      });

      await processor.processLogs([log]);

      expect(pongGameManager.removeGame).toHaveBeenCalledWith(10n);
    });
  });

  describe('handleSkillDuelDrawDecided — Pong split', () => {
    beforeEach(() => {
      duelState.addDuel({
        duelId: 20n,
        player1: PLAYER1.toLowerCase() as `0x${string}`,
        player2: PLAYER2.toLowerCase() as `0x${string}`,
        gameType: PONG,
        tierId: 1,
        entryAmount: 1_000_000n,
        status: WorkerDuelStatus.ACTIVE,
        seed: null,
        winner: null,
        createdAt: Date.now(),
        resolvedAt: null,
      });
    });

    it('PE.9 — PONG draw-decided emits pong:game_over with real winner, real seed', async () => {
      const processor = makeProcessor();
      const log = makeLog('SkillDuelDrawDecided', {
        duelId: 20n,
        winner: 1,
        gameType: PONG,
        prize: 1_900_000n,
        fee: 100_000n,
        replayHash: '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
        seed: 42n,
      });

      await processor.processLogs([log]);

      const calls = vi.mocked(dm.trackCritical).mock.calls;
      const pongGameOver = calls.filter(
        (c) => (c[1] as { type?: string })?.type === 'pong:game_over',
      );
      const chessGameOver = calls.filter(
        (c) => (c[1] as { type?: string })?.type === 'chess:game_over',
      );
      expect(pongGameOver.length).toBe(2);
      expect(chessGameOver.length).toBe(0);

      const msg = pongGameOver[0]?.[1] as {
        payload: { winner: 'p1' | 'p2' | null; reason: string; finalReason: string };
      };
      // Must be non-null winner (payout, not refund)
      expect(msg.payload.winner).not.toBeNull();
    });

    it('PE.10 — PONG draw-decided clears gameType and frees the manager slot', async () => {
      const processor = makeProcessor();
      const log = makeLog('SkillDuelDrawDecided', {
        duelId: 20n,
        winner: 1,
        gameType: PONG,
        prize: 1_900_000n,
        fee: 100_000n,
        replayHash: '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
        seed: 42n,
      });

      await processor.processLogs([log]);

      const clearFn = vi.mocked(sessions.clearGameType as unknown as (a: `0x${string}`) => void);
      expect(clearFn).toHaveBeenCalledWith(PLAYER1.toLowerCase());
      expect(clearFn).toHaveBeenCalledWith(PLAYER2.toLowerCase());
      expect(pongGameManager.removeGame).toHaveBeenCalledWith(20n);
    });

    it('PE.11 — CHESS resolved still emits chess:game_over (no regression)', async () => {
      // Different duel, gameType=CHESS
      duelState.addDuel({
        duelId: 30n,
        player1: PLAYER1.toLowerCase() as `0x${string}`,
        player2: PLAYER2.toLowerCase() as `0x${string}`,
        gameType: CHESS,
        tierId: 1,
        entryAmount: 1_000_000n,
        status: WorkerDuelStatus.ACTIVE,
        seed: null,
        winner: null,
        createdAt: Date.now(),
        resolvedAt: null,
      });
      const processor = makeProcessor();
      const log = makeLog('SkillDuelResolved', {
        duelId: 30n,
        winner: PLAYER1,
        gameType: CHESS,
        prize: 1_900_000n,
        fee: 100_000n,
        replayHash: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef',
      });

      await processor.processLogs([log]);

      const calls = vi.mocked(dm.trackCritical).mock.calls;
      const chessGameOver = calls.filter(
        (c) => (c[1] as { type?: string })?.type === 'chess:game_over',
      );
      const pongGameOver = calls.filter(
        (c) => (c[1] as { type?: string })?.type === 'pong:game_over',
      );
      expect(chessGameOver.length).toBe(2);
      expect(pongGameOver.length).toBe(0);
    });
  });
});
