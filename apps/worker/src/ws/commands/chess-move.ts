/**
 * Command: chess:move — player submits a move in an active chess game.
 *
 * Server-authoritative: validates turn order and legality via ChessGameManager.
 * Broadcasts updated state to both players. Schedules bot move if applicable.
 */
import type { AuthenticatedWebSocket } from '../types.js';
import type { HandlerDeps } from '../handlers.js';
import { sendError } from '../handlers.js';
import { logger } from '../../logger.js';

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

  const duelId = BigInt(payload.duelId);

  let state;
  try {
    state = deps.chessManager.applyMove(duelId, ws.address, payload.move);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('not_your_turn')) {
      sendError(ws, 'NOT_YOUR_TURN');
    } else if (msg.includes('game_not_found')) {
      sendError(ws, 'CHESS_GAME_NOT_FOUND');
    } else {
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

  // Broadcast chess:move_made to both players
  deps.sessions.notifyPlayers(
    [state.whiteAddress, state.blackAddress],
    {
      type: 'chess:move_made',
      payload: {
        duelId: payload.duelId,
        move: payload.move,
        fen: state.chess.fen(),
        whiteTimeMs: state.whiteTimeMs,
        blackTimeMs: state.blackTimeMs,
      },
    },
  );

  // If bot game and it's now the bot's turn, schedule bot move
  if (state.isBot && deps.chessBot) {
    const isWhiteTurn = state.chess.turn() === 'w';
    const currentPlayer = isWhiteTurn ? state.whiteAddress : state.blackAddress;
    // The bot is whichever player is NOT a real session
    if (!deps.sessions.get(currentPlayer)) {
      deps.chessBot.scheduleMove(duelId, currentPlayer);
    }
  }
}
