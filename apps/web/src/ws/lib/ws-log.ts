/**
 * Structured WebSocket log helper — every site emits the same envelope shape
 * (`{ action, ...fields }`).
 *
 * Severity API:
 *   - `wsLog(action, fields)` — defaults to `error` (preserves existing call
 *     sites where the event is genuinely noteworthy: invalid payload, auth
 *     failure, transport error, queue overflow, etc.).
 *   - `wsLog.info(action, fields)` — for informational lifecycle traces that
 *     belong in devtools but are NOT errors (e.g. normal `match:transition`
 *     from the tracedGameReducer). Goes to `console.log` so devtools does NOT
 *     render the red icon + stack trace.
 *   - `wsLog.error(action, fields)` — explicit error severity (same as
 *     calling `wsLog` directly).
 *
 * Centralised so the contract is one line per call. The 12+ call sites in
 * `useWebSocket.ts`, `game-reducer.ts`, `WebSocketProvider.tsx`, and the
 * `tracedGameReducer` all share the same envelope.
 *
 * @security The contract is "no payload bytes ever leak into logs" — fields
 *   should be discrete (action, length, type, code) and never a payload spread.
 */

import { getEnvContext } from '@cryptoduels/shared/src/lib/env-context.js';

type WsLogFields = Record<string, unknown>;

interface WsLogFn {
  (action: string, fields?: WsLogFields): void;
  info(action: string, fields?: WsLogFields): void;
  error(action: string, fields?: WsLogFields): void;
}

// ── Environment context (browser-safe: version falls back to 'unknown') ─

const envCtx = getEnvContext();

function emit(severity: 'info' | 'error', action: string, fields: WsLogFields): void {
  const json = JSON.stringify({ action, ...fields, ...envCtx });
  // Split deliberate: `console.info` keeps F12 clean for informational events
  // (devtools "info" severity, no red icon); `console.error` reserves the red
  // icon + stack trace for true anomalies. Project rule (AGENTS.md) forbids
  // residual `console.log` — `console.info` is the structured alternative.
  if (severity === 'info') {
    console.info(json);
  } else {
    console.error(json);
  }
}

const callable: WsLogFn = Object.assign(
  (action: string, fields: WsLogFields = {}) => emit('error', action, fields),
  {
    info: (action: string, fields: WsLogFields = {}) => emit('info', action, fields),
    error: (action: string, fields: WsLogFields = {}) => emit('error', action, fields),
  },
);

export const wsLog: WsLogFn = callable;

