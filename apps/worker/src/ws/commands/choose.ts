/**
 * Command: duel:choose — player makes a cosmetic choice (e.g., CARA/CRUZ).
 *
 * For VRF instant games, this is purely cosmetic — the outcome is determined
 * by the VRF seed, not the player's choice. The choice is logged for UX
 * purposes (showing the player's selection during the animation).
 */

import { logger } from '../../logger.js';
import type { AuthenticatedWebSocket } from '../types.js';

export function handleChoose(
  ws: AuthenticatedWebSocket,
  payload: { duelId: string; choice: string },
): void {
  logger.info('duel:choose', {
    address: ws.address,
    duelId: payload.duelId,
    choice: payload.choice,
  });
}
