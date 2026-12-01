/**
 * `duel:force_cancelled` handler for `gameReducer` — extracted to keep the
 * reducer under the 400-LoC cap (F3-G7). A pure move: guards, comments and
 * the returned object are unchanged.
 */

import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { wsLog } from '@/ws/lib/ws-log';
import type { GameState } from '@/ws/state/game-state';

type ForceCancelledMsg = Extract<ServerMessage, { type: 'duel:force_cancelled' }>;

/**
 * Terminal force-cancel handling: validate the payload, tolerate unknown
 * reason tokens from newer workers, and reset the match state to idle.
 */
export function handleForceCancelled(state: GameState, msg: ForceCancelledMsg): GameState {
  const { duelId, reason } = msg.payload ?? {};
  // Computed up front so BOTH log paths report the same field set — a
  // malformed payload can then be triaged from a single log line.
  // `rawReason` is captured as `unknown` first: inside the `!reasonValid`
  // branch the declared union is already narrowed to `never`, which would
  // make the diagnostic read below unreachable to the type checker.
  const rawReason: unknown = reason;
  // `timeout` was removed as a productive token — the worker now resolves
  // fallback correctly. A rolling deploy may still send it from an
  // outdated worker; the web tolerates unknown tokens (falls back to
  // 'emergency') so the UI never crashes.
  const reasonValid = reason === 'emergency' || reason === 'expired' || reason === 'dispute';
  if (!duelId) {
    // Structured log — discrete fields only, no payload spread
    // (project rule: "Never log WS payloads or auth tokens").
    wsLog('ws:invalid_force_cancelled_payload', { duelIdPresent: false, reasonValid });
    return state;
  }
  // Forward compatibility during rolling deploys: a NEWER worker may send
  // a reason token this build does not know. Dropping the message would
  // leave the player stuck on the duel screen — degrade to 'emergency'
  // and log the unknown token for observability.
  const effectiveReason = reasonValid
    ? (reason as 'emergency' | 'expired' | 'dispute')
    : 'emergency';
  if (!reasonValid) {
    wsLog('ws:unknown_force_cancelled_reason', {
      duelIdPresent: true,
      // Truncated and type-narrowed: the token is server-supplied, but a
      // bounded field keeps a rogue emitter from inflating log lines.
      reasonToken: typeof rawReason === 'string' ? rawReason.slice(0, 32) : typeof rawReason,
    });
  }
  return {
    ...state,
    activeDuelId: null,
    opponent: null,
    isOpponentBot: false,
    matchPhase: 'idle',
    duelResult: null,
    pendingGameStart: null,
    pendingPongGameStart: null,
    pongOpponentDisconnect: null,
    forceCancelledDuel: { duelId, reason: effectiveReason },
    commitRequired: null,
  };
}
