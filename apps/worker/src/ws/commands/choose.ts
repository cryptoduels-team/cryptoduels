/**
 * Command: duel:choose — player makes a cosmetic choice (e.g., CARA/CRUZ).
 *
 * For VRF instant games, this is purely cosmetic — the outcome is determined
 * by the VRF seed, not the player's choice. The choice is logged for UX
 * purposes (showing the player's selection during the animation).
 *
 * @security DUPLICATE REQUEST ID: Each requestId per duelId is accepted
 * exactly once. Duplicates are rejected with a warn log. The dedup map
 * is scoped to this module and cleared only on process restart (acceptable
 * for cosmetic-only handler — no fund implications).
 */

import { logger } from '../../logger.js';
import { sendError } from '../send-messages.js';
import type { AuthenticatedWebSocket } from '../types.js';

/**
 * Tracks seen requestIds per duelId for dedup.
 * Map<duelId, Set<requestId>>
 */
const seenRequestIds = new Map<string, Set<string>>();

export function handleChoose(
  ws: AuthenticatedWebSocket,
  payload: { duelId: string; choice: string; requestId?: string },
): void {
  // Dedup check: reject duplicate requestId per duelId
  if (payload.requestId) {
    const existing = seenRequestIds.get(payload.duelId);
    if (existing?.has(payload.requestId)) {
      logger.warn('duel:choose:duplicate', {
        address: ws.address,
        duelId: payload.duelId,
        requestId: payload.requestId,
      });
      sendError(ws, 'DUPLICATE_REQUEST_ID');
      return;
    }
    if (!existing) {
      seenRequestIds.set(payload.duelId, new Set([payload.requestId]));
    } else {
      existing.add(payload.requestId);
    }
  }

  logger.info('duel:choose', {
    address: ws.address,
    duelId: payload.duelId,
    choice: payload.choice,
  });
}
