/**
 * Pong + chess game-lifecycle message handlers for `gameReducer` —
 * extracted to keep the reducer under the 400-LoC cap (F3-G7).
 *
 * A pure move: the guards, comments and returned objects are unchanged.
 * `chess:game_start` stays in the reducer (it populates shared
 * `pendingGameStart`); this module owns the pong duel-screen messages.
 */

import type { ServerMessage } from '@cryptoduels/shared/types/message';
import type { GameState } from '@/ws/state/game-state';

/** Narrow the action payload to a server message (call-site only). */
export type GameStartMsg = Extract<ServerMessage, { type: 'pong:game_start' }>;
export type PongDisconnectMsg = Extract<ServerMessage, { type: 'pong:opponent_disconnected' }>;
export type PongReconnectedMsg = Extract<ServerMessage, { type: 'pong:opponent_reconnected' }>;
export type PongGameOverMsg = Extract<ServerMessage, { type: 'pong:game_over' }>;

/**
 * Handle the pong message family (game_start, opponent_disconnected /
 * reconnected, game_over) against the current state. Returns the SAME
 * state reference when a guard absorbs the message.
 */
export function handlePongMessage(
  state: GameState,
  msg: GameStartMsg | PongDisconnectMsg | PongReconnectedMsg | PongGameOverMsg,
): GameState {
  switch (msg.type) {
    case 'pong:game_start':
      // Dual guard: same pattern as chess:game_start (P4.4 R2, Sonnet R2-5).
      if (state.matchPhase !== 'matched' || state.activeDuelId !== msg.payload.duelId) return state;
      return { ...state, pendingPongGameStart: msg.payload };
    case 'pong:opponent_disconnected':
      if (state.activeDuelId !== msg.payload.duelId) return state;
      // Store the wire payload verbatim — the countdown start instant is captured
      // in the view (PongDisconnectBanner), keeping this reducer pure.
      return { ...state, pongOpponentDisconnect: msg.payload };
    case 'pong:opponent_reconnected':
      if (state.activeDuelId !== msg.payload.duelId) return state;
      return { ...state, pongOpponentDisconnect: null };
    case 'pong:game_over':
      // Only clear pong UI state — matchPhase advances via duel:resolved.
      if (state.activeDuelId !== msg.payload.duelId) return state;
      return { ...state, pendingPongGameStart: null, pongOpponentDisconnect: null };
  }
}
