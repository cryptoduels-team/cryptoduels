/**
 * Command: chess:resign — player resigns from an active chess game.
 *
 * Game end is handled by the manager's onGameEnd callback.
 */

import { logger } from '../../logger.js';
import type { HandlerDeps } from '../handlers.js';
import { sendError } from '../handlers.js';
import type { AuthenticatedWebSocket } from '../types.js';

export function handleChessResign(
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
    deps.chessManager.handleResign(duelId, ws.address);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('game_not_found')) {
      sendError(ws, 'CHESS_GAME_NOT_FOUND');
    } else {
      logger.warn('chess:resign_failed', {
        address: ws.address,
        duelId: payload.duelId,
        reason: msg,
      });
      sendError(ws, 'INTERNAL_ERROR');
    }
  }
}
