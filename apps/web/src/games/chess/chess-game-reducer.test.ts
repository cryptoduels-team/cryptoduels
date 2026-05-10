import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type ChessGameState,
  chessGameReducer,
  initialChessGameState,
  parseChessGameOverReason,
} from '@/games/chess/chess-game-reducer';
import type { GameResult } from '@/games/types';

const SAMPLE_RESULT: GameResult = {
  winnerId: '0xWinner',
  loserId: '0xLoser',
  winnerDisplay: 'WHITE',
  loserDisplay: 'BLACK',
  isTie: false,
};

describe('chessGameReducer', () => {
  it('initial state has no game-over flags and no last move', () => {
    expect(initialChessGameState.gameOver).toBe(false);
    expect(initialChessGameState.gameOverReason).toBeNull();
    expect(initialChessGameState.pendingResult).toBeNull();
    expect(initialChessGameState.lastMove).toBeNull();
    expect(initialChessGameState.confirmResign).toBe(false);
    expect(initialChessGameState.drawOffered).toBe(false);
    expect(initialChessGameState.opponentOfferedDraw).toBe(false);
  });

  it('MOVE_APPLIED stores fen + lastMove and clears resign/draw confirmations', () => {
    const seeded: ChessGameState = {
      ...initialChessGameState,
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      confirmResign: true,
      drawOffered: true,
      opponentOfferedDraw: true,
    };

    const next = chessGameReducer(seeded, {
      type: 'MOVE_APPLIED',
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      lastMove: { from: 'e2', to: 'e4' },
    });

    expect(next.fen).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    expect(next.lastMove).toEqual({ from: 'e2', to: 'e4' });
    expect(next.confirmResign).toBe(false);
    expect(next.drawOffered).toBe(false);
    expect(next.opponentOfferedDraw).toBe(false);
  });

  it('FEN_RESYNCED updates fen + clears UX flags but preserves lastMove', () => {
    const seeded: ChessGameState = {
      ...initialChessGameState,
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      lastMove: { from: 'e2', to: 'e4' },
      confirmResign: true,
      drawOffered: true,
      opponentOfferedDraw: true,
    };

    const next = chessGameReducer(seeded, {
      type: 'FEN_RESYNCED',
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    });

    expect(next.fen).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(next.lastMove).toEqual({ from: 'e2', to: 'e4' }); // preserved
    expect(next.confirmResign).toBe(false);
    expect(next.drawOffered).toBe(false);
    expect(next.opponentOfferedDraw).toBe(false);
  });

  it('GAME_OVER sets gameOver flag, reason and pending result', () => {
    const next = chessGameReducer(initialChessGameState, {
      type: 'GAME_OVER',
      reason: 'checkmate',
      result: SAMPLE_RESULT,
    });

    expect(next.gameOver).toBe(true);
    expect(next.gameOverReason).toBe('checkmate');
    expect(next.pendingResult).toEqual(SAMPLE_RESULT);
  });

  it('GAME_OVER is idempotent — second action does not change state', () => {
    const after = chessGameReducer(initialChessGameState, {
      type: 'GAME_OVER',
      reason: 'checkmate',
      result: SAMPLE_RESULT,
    });

    const second = chessGameReducer(after, {
      type: 'GAME_OVER',
      reason: 'resign',
      result: { ...SAMPLE_RESULT, winnerDisplay: 'BLACK', loserDisplay: 'WHITE' },
    });

    expect(second).toBe(after); // referential equality — no needless re-render
  });

  it('CONFIRM_RESIGN_TOGGLE flips the confirmation flag', () => {
    const after = chessGameReducer(initialChessGameState, { type: 'CONFIRM_RESIGN_TOGGLE' });
    expect(after.confirmResign).toBe(true);

    const back = chessGameReducer(after, { type: 'CONFIRM_RESIGN_TOGGLE' });
    expect(back.confirmResign).toBe(false);
  });

  it('DRAW_OFFERED sets drawOffered to true (cannot un-offer)', () => {
    const after = chessGameReducer(initialChessGameState, { type: 'DRAW_OFFERED' });
    expect(after.drawOffered).toBe(true);
  });

  it('OPPONENT_OFFERED_DRAW sets the flag to true (clearing is implicit via MOVE_APPLIED / FEN_RESYNCED)', () => {
    const after = chessGameReducer(initialChessGameState, {
      type: 'OPPONENT_OFFERED_DRAW',
    });
    expect(after.opponentOfferedDraw).toBe(true);

    // Clearing happens through other actions, not by re-dispatching with false.
    const cleared = chessGameReducer(after, {
      type: 'MOVE_APPLIED',
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      lastMove: { from: 'e2', to: 'e4' },
    });
    expect(cleared.opponentOfferedDraw).toBe(false);
  });

  it('does not mutate the input state', () => {
    const before: ChessGameState = { ...initialChessGameState };
    const beforeSnapshot = JSON.stringify(before);

    chessGameReducer(before, { type: 'GAME_OVER', reason: 'checkmate', result: SAMPLE_RESULT });
    chessGameReducer(before, { type: 'CONFIRM_RESIGN_TOGGLE' });
    chessGameReducer(before, { type: 'DRAW_OFFERED' });

    expect(JSON.stringify(before)).toBe(beforeSnapshot);
  });

  it('unknown action returns current state by reference (default branch)', () => {
    const result = chessGameReducer(initialChessGameState, {
      // @ts-expect-error testing the default branch — exhaustive switch must keep the input
      type: 'UNKNOWN_ACTION',
    });
    expect(result).toBe(initialChessGameState);
  });
});

describe('parseChessGameOverReason', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('passes through every canonical reason verbatim — no drift log', () => {
    expect(parseChessGameOverReason('checkmate')).toBe('checkmate');
    expect(parseChessGameOverReason('timeout')).toBe('timeout');
    expect(parseChessGameOverReason('resign')).toBe('resign');
    expect(parseChessGameOverReason('draw')).toBe('draw');
    expect(parseChessGameOverReason('stalemate')).toBe('stalemate');
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it('falls back to draw on any non-canonical input AND emits a contract-drift log', () => {
    expect(parseChessGameOverReason('ABANDONED')).toBe('draw');
    expect(parseChessGameOverReason('')).toBe('draw');
    expect(parseChessGameOverReason('Checkmate')).toBe('draw'); // case-sensitive

    expect(consoleErrorSpy).toHaveBeenCalledTimes(3);
    const firstCall = consoleErrorSpy.mock.calls[0]?.[0];
    expect(firstCall).toContain('chess:contract_drift');
    expect(firstCall).toContain('"received":"ABANDONED"');
    expect(firstCall).toContain('"fallback":"draw"');
  });
});
