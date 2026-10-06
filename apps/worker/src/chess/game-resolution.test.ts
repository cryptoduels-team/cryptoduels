/**
 * Game resolution unit tests — chess game ending logic.
 *
 * Tests cover: endGameWin, endGameDraw, endGame, checkGameEnd,
 * retry behavior on onGameEnd failure, and state transitions.
 */

import { Chess } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkGameEnd, endGame, endGameDraw, endGameWin } from './game-resolution.js';
import type { ChessGameResult, ChessGameState } from './types.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

afterEach(() => {
  vi.useRealTimers();
});

const PLAYER_A = '0x0000000000000000000000000000000000000001' as `0x${string}`;
const PLAYER_B = '0x0000000000000000000000000000000000000002' as `0x${string}`;

function createGameState(overrides?: Partial<ChessGameState>): ChessGameState {
  return {
    duelId: 1n,
    chess: new Chess(),
    whiteAddress: PLAYER_A,
    blackAddress: PLAYER_B,
    whiteTimeMs: 300_000,
    blackTimeMs: 300_000,
    lastMoveTimestamp: Date.now(),
    replayLog: [],
    drawOfferedBy: null,
    startedAt: Date.now() - 60_000,
    isBot: false,
    status: 'active',
    ...overrides,
  };
}

describe('game-resolution', () => {
  let removeGame: (duelId: bigint) => void;

  beforeEach(() => {
    vi.useFakeTimers();
    removeGame = vi.fn() as unknown as (duelId: bigint) => void;
  });

  describe('endGame', () => {
    it('sets status to resolving then resolved on success', async () => {
      const onGameEnd = vi.fn().mockResolvedValue(undefined);
      const state = createGameState();
      const result: ChessGameResult = {
        duelId: 1n,
        winner: PLAYER_A,
        reason: 'checkmate',
        replayLog: [],
      };

      endGame(1n, state, result, onGameEnd, removeGame);

      expect(state.status).toBe('resolving');

      // Wait for the promise chain to resolve
      await vi.advanceTimersByTimeAsync(0);

      expect(state.status).toBe('resolved');
      expect(removeGame).toHaveBeenCalledWith(1n);
    });

    it('retries once on onGameEnd failure before giving up', async () => {
      let callCount = 0;
      const onGameEnd = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount === 1) throw new Error('transient failure');
        // Second call succeeds
      });

      const state = createGameState();
      const result: ChessGameResult = {
        duelId: 1n,
        winner: PLAYER_A,
        reason: 'checkmate',
        replayLog: [],
      };

      endGame(1n, state, result, onGameEnd, removeGame);

      // Wait for both attempts
      await vi.advanceTimersByTimeAsync(0);

      expect(onGameEnd).toHaveBeenCalledTimes(2);
      expect(state.status).toBe('resolved');
      expect(removeGame).toHaveBeenCalledWith(1n);
    });

    it('marks as failed after retry also fails', async () => {
      const onGameEnd = vi.fn().mockRejectedValue(new Error('persistent failure'));
      const state = createGameState();
      const result: ChessGameResult = {
        duelId: 1n,
        winner: PLAYER_A,
        reason: 'checkmate',
        replayLog: [],
      };

      endGame(1n, state, result, onGameEnd, removeGame);

      await vi.advanceTimersByTimeAsync(0);

      expect(onGameEnd).toHaveBeenCalledTimes(2);
      expect(state.status).toBe('resolving'); // Preserved for manual recovery
      expect(removeGame).not.toHaveBeenCalled();
    });

    it('skips if status is already resolving', () => {
      const onGameEnd = vi.fn().mockResolvedValue(undefined);
      const state = createGameState({ status: 'resolving' });
      const result: ChessGameResult = {
        duelId: 1n,
        winner: PLAYER_A,
        reason: 'checkmate',
        replayLog: [],
      };

      endGame(1n, state, result, onGameEnd, removeGame);

      expect(onGameEnd).not.toHaveBeenCalled();
    });

    it('skips if status is already resolved', () => {
      const onGameEnd = vi.fn().mockResolvedValue(undefined);
      const state = createGameState({ status: 'resolved' });
      const result: ChessGameResult = {
        duelId: 1n,
        winner: PLAYER_A,
        reason: 'checkmate',
        replayLog: [],
      };

      endGame(1n, state, result, onGameEnd, removeGame);

      expect(onGameEnd).not.toHaveBeenCalled();
    });
  });

  describe('endGameWin', () => {
    it('calls endGame with winner result', () => {
      const onGameEnd = vi.fn().mockResolvedValue(undefined);
      const state = createGameState();

      endGameWin(1n, PLAYER_A, 'checkmate', state, onGameEnd, removeGame);

      expect(onGameEnd).toHaveBeenCalled();
      const result = onGameEnd.mock.calls[0][0] as ChessGameResult;
      expect(result.winner).toBe(PLAYER_A);
      expect(result.reason).toBe('checkmate');
    });
  });

  describe('endGameDraw', () => {
    it('calls endGame with null winner', () => {
      const onGameEnd = vi.fn().mockResolvedValue(undefined);
      const state = createGameState();

      endGameDraw(1n, 'stalemate', state, onGameEnd, removeGame);

      expect(onGameEnd).toHaveBeenCalled();
      const result = onGameEnd.mock.calls[0][0] as ChessGameResult;
      expect(result.winner).toBeNull();
      expect(result.reason).toBe('stalemate');
    });
  });

  describe('checkGameEnd', () => {
    it('detects checkmate and ends game', () => {
      const onGameEnd = vi.fn().mockResolvedValue(undefined);
      const state = createGameState();

      // Scholar's mate position: 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? 4.Qxf7#
      const chess = state.chess;
      chess.move('e4');
      chess.move('e5');
      chess.move('Bc4');
      chess.move('Nc6');
      chess.move('Qh5');
      chess.move('Nf6');
      chess.move('Qxf7');

      checkGameEnd(1n, state, onGameEnd, removeGame);

      expect(onGameEnd).toHaveBeenCalled();
      const result = onGameEnd.mock.calls[0][0] as ChessGameResult;
      expect(result.reason).toBe('checkmate');
    });

    it('does nothing if game is not over', () => {
      const onGameEnd = vi.fn().mockResolvedValue(undefined);
      const state = createGameState();

      checkGameEnd(1n, state, onGameEnd, removeGame);

      expect(onGameEnd).not.toHaveBeenCalled();
    });
  });
});
