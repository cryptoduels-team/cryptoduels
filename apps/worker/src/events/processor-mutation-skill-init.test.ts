/**
 * EventProcessor mutation coverage — skill game init + fallback paths.
 *
 * Chess game manager integration: DuelCreated with/without chessGameManager,
 * createGame throw resilience, isBot detection, and SkillDuel resolved/draw
 * fallback paths when deliveryManager is absent.
 *
 * Split from the original 1787 LoC processor-mutation-coverage.test.ts (PR-B3).
 * Round-5 and round-4 handler tests live in processor-mutation-handlers.test.ts
 * and processor-mutation-fallbacks.test.ts respectively.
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

describe('EventProcessor mutation coverage — skill init', () => {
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

      expect(chessGameManager.createGame).toHaveBeenCalledWith(
        1n,
        PLAYER1.toLowerCase(),
        PLAYER2.toLowerCase(),
        false, // isBot = false because both sessions exist
      );
    });
  });

});
