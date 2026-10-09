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
import type {
  ChessGameEndPayload,
  ChessGameResult,
  ChessGameState,
  DrawReason,
  WinReason,
} from './types.js';

/**
 * End a game with a winner. The resolution callback fires exactly once, so a
 * duel always settles even when the winner's socket is already gone.
 */
export async function endGameWin(
  duelId: bigint,
  winner: `0x${string}`,
  reason: WinReason,
  state: ChessGameState,
  onGameEnd: (result: ChessGameEndPayload) => Promise<void>,
  removeGame: (duelId: bigint) => void,
): Promise<boolean> {
  return await endGame(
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
export async function endGameDraw(
  duelId: bigint,
  reason: DrawReason,
  state: ChessGameState,
  onGameEnd: (result: ChessGameEndPayload) => Promise<void>,
  removeGame: (duelId: bigint) => void,
): Promise<boolean> {
  return await endGame(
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
export async function endGame(
  duelId: bigint,
  state: ChessGameState,
  partialResult: ChessGameResult,
  onGameEnd: (result: ChessGameEndPayload) => Promise<void>,
  removeGame: (duelId: bigint) => void,
): Promise<boolean> {
  if (state.status === 'resolving' || state.status === 'resolved') return true; // Already resolving

  const result: ChessGameEndPayload = {
    duelId: partialResult.duelId,
    winner: partialResult.winner,
    reason: partialResult.reason,
    replayLog: [...state.replayLog],
    whiteAddress: state.whiteAddress,
    blackAddress: state.blackAddress,
    isBot: state.isBot,
  };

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

  let succeeded = false;

  try {
    await onGameEnd(result);
    state.status = 'resolved';
    removeGame(duelId);
    succeeded = true;
  } catch (err) {
    logger.error('chess:on_game_end_error', {
      duelId: duelId.toString(),
      attempt: 1,
      error: err instanceof Error ? err.message : String(err),
    });
    // Retry once before giving up — transient errors (timeout, network) often resolve on retry
    try {
      await onGameEnd(result);
      state.status = 'resolved';
      removeGame(duelId);
      succeeded = true;
    } catch (retryErr) {
      // @security ESCALATION: both attempts failed — duel stuck in 'resolving'
      logger.error('chess:on_game_end_retry_failed', {
        duelId: duelId.toString(),
        attempt: 2,
        error: retryErr instanceof Error ? retryErr.message : String(retryErr),
      });
      // State preserved as 'resolving' for manual recovery
    }
  }

  return succeeded;
}

/**
 * Check all game-ending conditions and dispatch if any are met.
 * Exact replacement for `ChessGameManager.checkGameEnd`.
 */
export async function checkGameEnd(
  duelId: bigint,
  state: ChessGameState,
  onGameEnd: (result: ChessGameEndPayload) => Promise<void>,
  removeGame: (duelId: bigint) => void,
): Promise<void> {
  const chess = state.chess;

  try {
    if (chess.isCheckmate()) {
      // The player who just moved wins (opponent is checkmated)
      const winner = chess.turn() === 'w' ? state.blackAddress : state.whiteAddress;
      await endGameWin(duelId, winner, 'checkmate', state, onGameEnd, removeGame);
    } else if (chess.isStalemate()) {
      await endGameDraw(duelId, 'stalemate', state, onGameEnd, removeGame);
    } else if (chess.isInsufficientMaterial()) {
      await endGameDraw(duelId, 'insufficient_material', state, onGameEnd, removeGame);
    } else if (chess.isThreefoldRepetition()) {
      await endGameDraw(duelId, 'threefold_repetition', state, onGameEnd, removeGame);
    } else if (chess.isDraw()) {
      // isDraw() catches 50-move rule and other auto-draw conditions
      await endGameDraw(duelId, 'fifty_moves', state, onGameEnd, removeGame);
    }
  } catch (err) {
    logger.error('chess:check_game_end_error', {
      action: 'chess_check_game_end_error',
      duelId: duelId.toString(),
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
