/**
 * Structured WebSocket log helper — every site emits the same envelope shape
 * (`{ action, ...fields }`) via `console.error(JSON.stringify(...))`.
 *
 * Centralised so the contract is one line: `wsLog('ws:event_name', { extra })`.
 * Without this helper, the 9 call sites in `useWebSocket.ts` and
 * `state/game-reducer.ts` would duplicate the `JSON.stringify` boilerplate
 * — and one of them would inevitably drift into a non-structured shape.
 *
 * @security The contract is "no payload bytes ever leak into logs" — fields
 *   should be discrete (action, length, type, code) and never a payload spread.
 */

export function wsLog(action: string, fields: Record<string, unknown> = {}): void {
  console.error(JSON.stringify({ action, ...fields }));
}
