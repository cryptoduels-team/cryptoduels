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
 *   - the player is still actively searching — `'searching'` only. `'pending'`
 *     (match found, on-chain creation in progress) has its own PENDING_TIMEOUT
 *     recovery and must NOT be re-queued mid-flight.
 */

import type { WsConnectionState } from '@/ws/hooks/useWebSocket';
import type { MatchPhase } from '@/ws/state/game-reducer';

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
