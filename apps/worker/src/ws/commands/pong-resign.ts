/**
 * Command: pong:resign — player forfeits an active Pong duel.
 *
 * Resigning slot loses; opponent wins. Triggers `manager.endGame` synchronously,
 * which invokes the configured handler (emits `PongGameEnded` on the bus →
 * `PongResolver` settles on-chain).
 *
 * @security Funds path. Resigning translates 1:1 to `resolveSkillDuel(winnerIndex)`
 * on-chain. Slot derivation is authoritative server-side (no client-supplied slot).
 */

import { logger } from '../../logger.js';
import type { HandlerDeps } from '../handlers.js';
import { sendError } from '../handlers.js';
import type { AuthenticatedWebSocket } from '../types.js';

export async function handlePongResign(
  ws: AuthenticatedWebSocket,
  payload: { duelId: string },
  deps: HandlerDeps,
): Promise<void> {
  if (!ws.address) return;
  if (!deps.pongManager) {
    sendError(ws, 'INTERNAL_ERROR');
    return;
  }

  const game = deps.pongManager.getGameByPlayer(ws.address);
  if (!game) {
    sendError(ws, 'PONG_GAME_NOT_FOUND');
    return;
  }

  const resigneeSlot: 1 | 2 = ws.address === game.state.p1Address ? 1 : 2;
  const winnerSlot: 'p1' | 'p2' = resigneeSlot === 1 ? 'p2' : 'p1';

  try {
    deps.pongManager.endGame(game, winnerSlot, 'forfeit');
    logger.info('pong:resign', {
      action: 'pong_resign',
      duelId: payload.duelId,
      resignee: ws.address,
      winner: winnerSlot,
    });
  } catch (err) {
    logger.error('pong:resign_failed', {
      action: 'pong_resign_failed',
      duelId: payload.duelId,
      address: ws.address,
      error: err instanceof Error ? err.message : String(err),
    });
    sendError(ws, 'INTERNAL_ERROR');
  }
}
