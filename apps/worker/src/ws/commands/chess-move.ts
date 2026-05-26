/**
 * Command: chess:move — player submits a move in an active chess game.
 *
 * Server-authoritative: validates turn order and legality via ChessGameManager.
 * Broadcasts updated state to both players. Schedules bot move if applicable.
 */

import { logger } from '../../logger.js';
import type { HandlerDeps } from '../handlers.js';
import { sendError } from '../handlers.js';
import type { AuthenticatedWebSocket } from '../types.js';

export function handleChessMove(
  ws: AuthenticatedWebSocket,
  payload: { duelId: string; move: string; fen: string },
  deps: HandlerDeps,
): void {
  if (!ws.address) return;
  if (!deps.chessManager) {
    sendError(ws, 'INTERNAL_ERROR');
    return;
  }

  let duelId: bigint;
  try {
    duelId = BigInt(payload.duelId);
  } catch {
    sendError(ws, 'CHESS_GAME_NOT_FOUND');
    return;
  }

  let _state: ReturnType<typeof deps.chessManager.applyMove> | undefined;
  try {
    _state = deps.chessManager.applyMove(duelId, ws.address, payload.move);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('not_your_turn')) {
      sendError(ws, 'NOT_YOUR_TURN');
    } else if (msg.includes('game_not_found')) {
      sendError(ws, 'CHESS_GAME_NOT_FOUND');
    } else {
      logger.warn('chess:move_unhandled_error', {
        address: ws.address,
        duelId: payload.duelId,
        move: payload.move,
        error: msg,
      });
      sendError(ws, 'ILLEGAL_MOVE');
    }
    logger.debug('chess:move_rejected', {
      address: ws.address,
      duelId: payload.duelId,
      move: payload.move,
      reason: msg,
    });
    return;
  }

  // Get read-only snapshot for broadcasting (no further mutation needed)
  const snapshot = deps.chessManager.getGameSnapshot(duelId);
  if (!snapshot || snapshot.status !== 'active') return; // Game ended during applyMove (timeout/checkmate) or resolving

  // Broadcast chess:move_made to both players
  deps.sessions.notifyPlayers([snapshot.whiteAddress, snapshot.blackAddress], {
    type: 'chess:move_made',
    payload: {
      duelId: payload.duelId,
      move: payload.move,
      fen: snapshot.fen,
      whiteTimeMs: snapshot.whiteTimeMs,
      blackTimeMs: snapshot.blackTimeMs,
    },
  });

  // If bot game and it's now the bot's turn, schedule bot move
  if (snapshot.isBot && deps.chessBot) {
    const currentPlayer = snapshot.turn === 'w' ? snapshot.whiteAddress : snapshot.blackAddress;
    // The bot is whichever player is NOT a real session
    if (!deps.sessions.get(currentPlayer)) {
      deps.chessBot.scheduleMove(duelId, currentPlayer);
    }
  }
}
