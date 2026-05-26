/**
 * Commands: chess:draw_offer and chess:draw_accept.
 *
 * Draw offer notifies the opponent. If bot game, auto-accepts after 1s.
 * Draw accept validates that an offer exists and resolves the game.
 */

import { logger } from '../../logger.js';
import type { HandlerDeps } from '../handlers.js';
import { sendError } from '../handlers.js';
import type { AuthenticatedWebSocket } from '../types.js';

export function handleChessDrawOffer(
  ws: AuthenticatedWebSocket,
  payload: { duelId: string },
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

  try {
    deps.chessManager.handleDrawOffer(duelId, ws.address);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('game_not_found')) {
      sendError(ws, 'CHESS_GAME_NOT_FOUND');
    } else {
      logger.warn('chess:draw_offer_unhandled_error', {
        address: ws.address,
        duelId: payload.duelId,
        error: msg,
      });
      sendError(ws, 'INTERNAL_ERROR');
    }
    return;
  }

  // Game may have ended if opponent already offered (auto-accept by manager)
  const snapshot = deps.chessManager.getGameSnapshot(duelId);
  if (!snapshot || snapshot.status !== 'active') return; // Game ended or resolving (draw accepted via double-offer)

  // Notify opponent about the draw offer
  const opponent =
    ws.address === snapshot.whiteAddress ? snapshot.blackAddress : snapshot.whiteAddress;

  deps.sessions.notifyPlayer(opponent, {
    type: 'chess:draw_offered',
    payload: {
      duelId: payload.duelId,
      by: ws.address,
    },
  });

  // If bot game, schedule auto-accept
  if (snapshot.isBot && deps.chessBot) {
    if (!deps.sessions.get(opponent)) {
      deps.chessBot.scheduleDrawAccept(duelId, opponent);
    }
  }
}

export function handleChessDrawAccept(
  ws: AuthenticatedWebSocket,
  payload: { duelId: string },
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

  try {
    deps.chessManager.handleDrawAccept(duelId, ws.address);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('game_not_found')) {
      sendError(ws, 'CHESS_GAME_NOT_FOUND');
    } else if (msg.includes('no_draw_offer')) {
      logger.debug('chess:draw_accept_no_offer', {
        address: ws.address,
        duelId: payload.duelId,
      });
      sendError(ws, 'ILLEGAL_MOVE');
    } else {
      logger.warn('chess:draw_accept_unhandled_error', {
        address: ws.address,
        duelId: payload.duelId,
        error: msg,
      });
      sendError(ws, 'INTERNAL_ERROR');
    }
  }
}
