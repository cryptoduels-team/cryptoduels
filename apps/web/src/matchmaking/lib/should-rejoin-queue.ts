/**
 * shouldRejoinQueue — decides whether the client must RE-send `queue:join`
 * after the WebSocket transitions back into 'connected'.
 *
 * The FIRST join is owned by the connect effect in LiveMatchmaking (gated by
 * joinedRef). This covers the RECONNECT case: when the socket drops, the worker
 * keeps the player in the queue only for a short grace period; once it elapses
 * the player is removed. A silent reconnect then leaves the client rendering
 * "searching" while the server holds no queue entry — the player never matches
 * and, as the socket keeps dropping, sees the "Conectando al servidor…" +
 * re-Sign-in loop. Re-announcing on the rising edge into 'connected' restores
 * the server-side queue entry.
 *
 * Fires only when ALL hold:
 *   - rising edge: `prevState !== 'connected' && state === 'connected'`
 *   - the player had already joined once (`hasJoined`)
 *   - the player is still actively searching — `'searching'` only.
 *
 * Two phases are deliberately EXCLUDED (do not "fix" by adding them):
 *   - `'pending'` — match found, on-chain duel creation in progress. A re-join
 *     here hits ALREADY_IN_DUEL on the worker and triggers stale-state recovery
 *     that can clear the in-flight saga (fund-integrity hazard). The client's
 *     PENDING_TIMEOUT_MS fires after 30 s and derives a 'confirming' phase
 *     (not 'error') — see derive-phase.ts for the full precedence.
 *   - `'offered'` — bot consent flow. `offerBotMatch` already removed the player
 *     from the queue and armed a silence timer in `pendingOffers` (worker
 *     bot-consent.ts). A naive re-join would re-add the player while that timer
 *     stays live, so it would later clear the freshly re-joined player. Proper
 *     recovery needs server-side offer coordination — see tech-debt note.
 *     With defaults this is moot: offer window (10s) < queue grace (15s) and
 *     consent is off by default.
 */

import type { WsConnectionState } from '@/ws/hooks/useWebSocket';
import type { MatchPhase } from '@/ws/state/game-state';

export interface ShouldRejoinQueueInput {
  readonly prevState: WsConnectionState;
  readonly state: WsConnectionState;
  readonly hasJoined: boolean;
  readonly matchPhase: MatchPhase;
}

export function shouldRejoinQueue({
  prevState,
  state,
  hasJoined,
  matchPhase,
}: ShouldRejoinQueueInput): boolean {
  if (state !== 'connected' || prevState === 'connected') return false;
  if (!hasJoined) return false;
  return matchPhase === 'searching';
}
