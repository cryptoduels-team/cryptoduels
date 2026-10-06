/**
 * Skill game routing — unit tests for routeGameStart.
 *
 * Verifies that the function correctly dispatches CHESS, PONG, and other
 * game types to their respective handlers, and warns when a game manager
 * is absent.
 */

import { GameType } from '@cryptoduels/shared/types/duel';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import * as chessHandlers from './chess-handlers.js';
import * as pongHandlers from './pong-handlers.js';
import { routeGameStart } from './skill-game-routing.js';

// ── Mocks ──────────────────────────────────────────────────────────────

const startChessDuelSpy = vi.spyOn(chessHandlers, 'startChessDuel').mockReturnValue();
const startPongDuelSpy = vi.spyOn(pongHandlers, 'startPongDuel').mockReturnValue();
const loggerWarnSpy = vi.spyOn(logger, 'warn').mockReturnValue();

const notifyPlayersSpy = vi.fn();

const mockSessions = {
  notifyPlayers: notifyPlayersSpy,
} as unknown as import('../ws/sessions.js').SessionManager;

const mockDeliveryManager = {
  trackCritical: vi.fn(),
  acknowledge: vi.fn(),
  clear: vi.fn(),
  get pendingCount() {
    return 0;
  },
} as unknown as import('../ws/delivery-manager.js').DeliveryManager;

const mockChessManager = {
  createGame: vi.fn(),
} as unknown as import('../chess/game-manager.js').ChessGameManager;

const mockPongManager = {
  createGame: vi.fn(),
} as unknown as import('../games/pong/game-manager.js').PongGameManager;

const testArgs = {
  duelId: 42n,
  player1: '0x1111111111111111111111111111111111111111' as `0x${string}`,
  player2: '0x2222222222222222222222222222222222222222' as `0x${string}`,
  gameType: 0,
  tierId: 1,
  entryAmount: 1_000000n,
};

// ── Tests ──────────────────────────────────────────────────────────────

describe('routeGameStart', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('CHESS', () => {
    it('calls startChessDuel when chess manager is present', () => {
      routeGameStart(testArgs, testArgs.player1, testArgs.player2, GameType.CHESS, {
        sessions: mockSessions,
        deliveryManager: mockDeliveryManager,
        chessManager: mockChessManager,
        pongManager: mockPongManager,
      });

      expect(startChessDuelSpy).toHaveBeenCalledTimes(1);
      expect(startChessDuelSpy).toHaveBeenCalledWith(
        testArgs,
        testArgs.player1,
        testArgs.player2,
        expect.objectContaining({
          chessManager: mockChessManager,
          sessions: mockSessions,
          deliveryManager: mockDeliveryManager,
        }),
      );
    });

    it('warns and does NOT call startChessDuel when chess manager is absent', () => {
      routeGameStart(testArgs, testArgs.player1, testArgs.player2, GameType.CHESS, {
        sessions: mockSessions,
        deliveryManager: mockDeliveryManager,
        pongManager: mockPongManager,
      });

      expect(startChessDuelSpy).not.toHaveBeenCalled();
      expect(loggerWarnSpy).toHaveBeenCalledWith(
        'event:skill_game_no_manager',
        expect.objectContaining({ duelId: '42', gameType: GameType.CHESS }),
      );
    });
  });

  describe('PONG', () => {
    it('calls startPongDuel when pong manager is present', () => {
      routeGameStart(testArgs, testArgs.player1, testArgs.player2, GameType.PONG, {
        sessions: mockSessions,
        deliveryManager: mockDeliveryManager,
        chessManager: mockChessManager,
        pongManager: mockPongManager,
      });

      expect(startPongDuelSpy).toHaveBeenCalledTimes(1);
      expect(startPongDuelSpy).toHaveBeenCalledWith(
        testArgs,
        testArgs.player1,
        testArgs.player2,
        expect.objectContaining({
          pongManager: mockPongManager,
          sessions: mockSessions,
          deliveryManager: mockDeliveryManager,
        }),
      );
    });

    it('warns and does NOT call startPongDuel when pong manager is absent', () => {
      routeGameStart(testArgs, testArgs.player1, testArgs.player2, GameType.PONG, {
        sessions: mockSessions,
        deliveryManager: mockDeliveryManager,
        chessManager: mockChessManager,
      });

      expect(startPongDuelSpy).not.toHaveBeenCalled();
      expect(loggerWarnSpy).toHaveBeenCalledWith(
        'event:pong_no_manager',
        expect.objectContaining({ duelId: '42', gameType: GameType.PONG }),
      );
    });
  });

  describe('other game types', () => {
    it('calls notifyPlayers with duel:resolving for non-skill games', () => {
      routeGameStart(testArgs, testArgs.player1, testArgs.player2, GameType.COIN_FLIP, {
        sessions: mockSessions,
        deliveryManager: mockDeliveryManager,
      });

      expect(notifyPlayersSpy).toHaveBeenCalledWith([testArgs.player1, testArgs.player2], {
        type: 'duel:resolving',
        payload: { duelId: '42' },
      });
      expect(startChessDuelSpy).not.toHaveBeenCalled();
      expect(startPongDuelSpy).not.toHaveBeenCalled();
      expect(loggerWarnSpy).not.toHaveBeenCalled();
    });
  });
});
