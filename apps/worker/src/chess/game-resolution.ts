/**
 * Game ending logic for Chess — extracted from ChessGameManager.
 *
 * Contains the terminal condition checks and resolution dispatch
 * that operate on game state. Replaces the private methods:
 * checkGameEnd, endGame, endGameWin, endGameDraw.
 *
 * @security All game-ending paths are server-authoritative — the client
 * NEVER decides the outcome. The `onGameEnd` callback fires once, with
 * an automatic single retry on transient failure before manual recovery.
 */

import { logger } from '../logger.js';
import type { ChessGameState, ChessGameResult, DrawReason, WinReason } from './types.js';

/**
 * End a game with a winner and fire the resolution callback.
 * Exact replacement for `ChessGameManager.endGameWin`.
 */
export function endGameWin(
  duelId: bigint,
  winner: `0x${string}`,
  reason: WinReason,
  state: ChessGameState,
  onGameEnd: (result: ChessGameResult) => Promise<void>,
  removeGame: (duelId: bigint) => void,
): void {
  endGame(
    duelId,
    state,
    { duelId, winner, reason, replayLog: [] },
    onGameEnd,
    removeGame,
  );
}

/**
 * End a game as a draw and fire the resolution callback.
 * Exact replacement for `ChessGameManager.endGameDraw`.
 */
export function endGameDraw(
  duelId: bigint,
  reason: DrawReason,
  state: ChessGameState,
  onGameEnd: (result: ChessGameResult) => Promise<void>,
  removeGame: (duelId: bigint) => void,
): void {
  endGame(
    duelId,
    state,
    { duelId, winner: null, reason, replayLog: [] },
    onGameEnd,
    removeGame,
  );
}

/**
 * End a game and fire the resolution callback.
 * Exact replacement for `ChessGameManager.endGame`.
 */
export function endGame(
  duelId: bigint,
  state: ChessGameState,
  partialResult: ChessGameResult,
  onGameEnd: (result: ChessGameResult) => Promise<void>,
  removeGame: (duelId: bigint) => void,
): void {
  if (state.status === 'resolving' || state.status === 'resolved') return; // Already resolving

  const result = {
    ...partialResult,
    replayLog: [...state.replayLog],
  } satisfies ChessGameResult;

  logger.info('chess:game_ended', {
    action: 'chess_game_ended',
    duelId: duelId.toString(),
    winner: partialResult.winner,
    reason: partialResult.reason,
    moveCount: state.replayLog.length,
    durationMs: Date.now() - state.startedAt,
  });

  // Mark as resolving to prevent re-entry, but keep state for retry on failure
  state.status = 'resolving';

  onGameEnd(result)
    .then(() => {
      state.status = 'resolved';
      removeGame(duelId);
    })
    .catch((err) => {
      logger.error('chess:on_game_end_error', {
        duelId: duelId.toString(),
        attempt: 1,
        error: err instanceof Error ? err.message : String(err),
      });
      // Retry once before giving up — transient errors (timeout, network) often resolve on retry
      onGameEnd(result)
        .then(() => {
          state.status = 'resolved';
          removeGame(duelId);
        })
        .catch((retryErr) => {
          // @security ESCALATION: both attempts failed — duel stuck in 'resolving'
          logger.error('chess:on_game_end_retry_failed', {
            duelId: duelId.toString(),
            attempt: 2,
            error: retryErr instanceof Error ? retryErr.message : String(retryErr),
          });
          // State preserved as 'resolving' for manual recovery
        });
    });
}

/**
 * Check all game-ending conditions and dispatch if any are met.
 * Exact replacement for `ChessGameManager.checkGameEnd`.
 */
export function checkGameEnd(
  duelId: bigint,
  state: ChessGameState,
  onGameEnd: (result: ChessGameResult) => Promise<void>,
  removeGame: (duelId: bigint) => void,
): void {
  const chess = state.chess;

  if (chess.isCheckmate()) {
    // The player who just moved wins (opponent is checkmated)
    const winner = chess.turn() === 'w' ? state.blackAddress : state.whiteAddress;
    endGameWin(duelId, winner, 'checkmate', state, onGameEnd, removeGame);
  } else if (chess.isStalemate()) {
    endGameDraw(duelId, 'stalemate', state, onGameEnd, removeGame);
  } else if (chess.isInsufficientMaterial()) {
    endGameDraw(duelId, 'insufficient_material', state, onGameEnd, removeGame);
  } else if (chess.isThreefoldRepetition()) {
    endGameDraw(duelId, 'threefold_repetition', state, onGameEnd, removeGame);
  } else if (chess.isDraw()) {
    // isDraw() catches 50-move rule and other auto-draw conditions
    endGameDraw(duelId, 'fifty_moves', state, onGameEnd, removeGame);
  }
}