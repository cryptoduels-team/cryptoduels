/**
 * DuelReaper operational helpers — extracted from the main class.
 *
 * Pure helper methods with no Stryker-disable coverage, extracted to keep
 * DuelReaper under 400 lines.
 */

import type { ServerMessage } from '@cryptoduels/shared/types/message';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import type { DuelStateManager, WorkerDuel } from './state.js';

/**
 * Remove all VRF request tracking entries for a duel.
 */
export function clearVrfTracking(duelState: DuelStateManager, duelId: string): void {
  const vrfRequests = duelState.getVrfRequestsForDuel(duelId);
  for (const reqId of vrfRequests) {
    duelState.clearVrfRequest(reqId);
  }
}

/**
 * Cancel in-memory state, clear VRF tracking, notify players, and clean matchmaking.
 */
export async function reapDuel(
  duelState: DuelStateManager,
  matchmaking: IMatchmakingQueue,
  sessions: ISessionManager,
  duel: WorkerDuel,
  duelIdStr: string,
  reason: 'emergency' | 'expire',
): Promise<void> {
  duelState.cancelDuel(duelIdStr);
  clearVrfTracking(duelState, duelIdStr);
  notifyPlayers(sessions, duel, duelIdStr, reason);
  await clearMatchmaking(matchmaking, duel.player1, duel.player2, duelIdStr);
}

/**
 * Send force_cancelled notification to both players.
 *
 * Fire-and-forget notification — no correlationId by design (same pattern as
 * duel:choice_made, match:found). Undelivered messages logged as warning;
 * reconnecting players self-heal via matchmaking state check, not replay.
 */
/**
 * Reconcile an in-memory duel whose on-chain status is already EXPIRED.
 *
 * Extracted so the state cleanup, the matchmaking cleanup and the client
 * notification always travel together: the first version of this path informed
 * nobody, because only the reap path notified. A player must learn the outcome
 * the same way whether the reaper saw the expiry before or after its own
 * transaction was mined.
 */
export function selfHealExpiredDuel(
  deps: { duelState: DuelStateManager; sessions: ISessionManager },
  duel: WorkerDuel,
  duelIdStr: string,
): void {
  deps.duelState.expireDuel(duelIdStr);
  clearVrfTracking(deps.duelState, duelIdStr);
  notifyPlayers(deps.sessions, duel, duelIdStr, 'expire');
}

export function notifyPlayers(
  sessions: ISessionManager,
  duel: WorkerDuel,
  duelId: string,
  reason: 'emergency' | 'expire',
): void {
  // Map resolution reason to the WS message's expected values.
  // 'expire' → 'expired' (ADR-0021: truthful token, rendered by the web as
  // "Duelo expirado" — never masquerade an expiry as an emergency cancel).
  // 'emergency' → 'emergency' (operator emergency cancel).
  // NOTE: `timeout` was removed as a productive wire token — the worker
  // now resolves fallback correctly (duel:resolved with resolutionSource:
  // 'fallback'). The web's game-reducer tolerates unknown tokens from a
  // rolling deploy (falls back to 'emergency').
  const wsReason: 'emergency' | 'expired' = reason === 'expire' ? 'expired' : reason;
  const message: ServerMessage = {
    type: 'duel:force_cancelled',
    payload: {
      duelId,
      reason: wsReason,
    },
  };
  const p1 = sessions.notifyPlayer(duel.player1, message);
  const p2 = sessions.notifyPlayer(duel.player2, message);
  if (!p1 || !p2) {
    logger.warn('reaper:notification_undelivered', {
      duelId,
      player1Delivered: p1,
      player2Delivered: p2,
    });
  }
}

/**
 * Clear matchmaking inDuel state for both players.
 */
export async function clearMatchmaking(
  matchmaking: IMatchmakingQueue,
  player1: `0x${string}`,
  player2: `0x${string}`,
  duelId: string,
): Promise<void> {
  const results = await Promise.allSettled([
    matchmaking.clearDuel(player1),
    matchmaking.clearDuel(player2),
  ]);
  for (const r of results) {
    if (r.status === 'rejected') {
      logger.error('reaper:clear_matchmaking_failed', {
        duelId,
        error: r.reason instanceof Error ? r.reason.message : String(r.reason),
      });
    }
  }
}
