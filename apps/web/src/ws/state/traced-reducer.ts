/**
 * tracedGameReducer — `gameReducer` wrapped with structured tracing of
 * matchmaking lifecycle transitions.
 *
 * The pure reducer (`gameReducer`) stays pure and property-tested. This
 * decorator lives at the IO boundary (WebSocketProvider) and emits a
 * `match:transition` log for each lifecycle message: the phase before/after
 * and whether the reducer IGNORED the message (guard-discard, i.e.
 * `next === prev`). Without this, devtools cannot distinguish "the server
 * sent nothing" from "the server sent it and a phase guard dropped it" — the
 * exact ambiguity behind the frozen-00:00 matchmaking report.
 *
 * Lifecycle events are low-volume (a handful per match, not per-frame), so the
 * trace is always-on rather than gated behind a debug flag.
 *
 * @remarks This is an intentional side effect inside a `useReducer` reducer.
 *   Under React StrictMode (dev only) reducers are double-invoked, so each
 *   transition logs twice locally. Production and Vercel preview builds (where
 *   the director reproduces) do NOT double-invoke, so they log once. The
 *   guard-discard visibility (`ignored`) requires before/after state, which is
 *   only available at the reducer boundary — hence the wrapper over a
 *   dispatch-middleware that cannot observe the resulting state.
 *
 * @security Logs discrete fields only (message type, phase names, error code).
 *   Never spreads a payload — same contract as `wsLog`.
 */

import { wsLog } from '@/ws/lib/ws-log';
import { type Action, type GameState } from '@/ws/state/game-state';
import { gameReducer } from '@/ws/state/game-reducer';

/** WS message types whose reducer transitions are traced for diagnostics. */
const TRACED_MESSAGE_TYPES: ReadonlySet<string> = new Set([
  'queue:joined',
  'queue:left',
  'queue:bot_offered',
  'match:pending',
  'match:found',
  'duel:cancelled',
  'duel:force_cancelled',
  'duel:resolving',
  'duel:resolved',
  'error',
]);

export function tracedGameReducer(state: GameState, action: Action): GameState {
  const next = gameReducer(state, action);

  if (action.type === 'WS_MESSAGE' && TRACED_MESSAGE_TYPES.has(action.payload.type)) {
    // next === state holds only when a phase guard returned the input
    // unchanged — the "server sent it but the reducer dropped it" case.
    // That's the only case worth raising as `error` in devtools (red icon,
    // stack trace); normal transitions use `info` so F12 stays readable.
    const ignored = next === state;
    const fields = {
      msg: action.payload.type,
      from: state.matchPhase,
      to: next.matchPhase,
      ignored,
      ...(action.payload.type === 'error' ? { code: action.payload.payload.code } : {}),
    };
    if (ignored) {
      wsLog.error('match:transition', fields);
    } else {
      wsLog.info('match:transition', fields);
    }
  }

  return next;
}
