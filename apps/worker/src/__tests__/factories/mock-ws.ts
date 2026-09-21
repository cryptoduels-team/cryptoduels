/**
 * Shared mock WebSocket factories for worker tests.
 *
 * Creates AuthenticatedWebSocket mocks with message tracking. Sent messages are
 * parsed and typed against the shared `ServerMessage` discriminated union, so
 * tests can use `findMessageOrFail` (from `@cryptoduels/shared`) to get full
 * type-safety on `payload`/`correlationId` without manual guards.
 */

import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import { vi } from 'vitest';
import type { AuthenticatedWebSocket } from '../../ws/types.js';
import { PLAYER_A } from './constants.js';

/** Options for makeWs. */
export interface MakeWsOpts {
  /** Player address; pass `undefined` to test auth-gated paths. */
  address?: `0x${string}`;
}

/**
 * Create a fake authenticated WebSocket for tests.
 *
 * Tracks all sent messages in an internal `_sent` array accessible
 * via `sentMessages(ws)` and `findSent(ws, type)`.
 */
export function makeWs(opts?: `0x${string}` | MakeWsOpts): AuthenticatedWebSocket {
  const sent: ServerMessage[] = [];
  const addr = typeof opts === 'object' ? opts.address : opts;
  return {
    address: addr,
    authenticated: true,
    connectedAt: Date.now(),
    isAlive: true,
    rateLimitViolations: 0,
    readyState: 1, // WebSocket.OPEN
    send: vi.fn((data: string) => {
      try {
        sent.push(JSON.parse(data) as ServerMessage);
      } catch {
        // Best-effort: keep the message-store typed as ServerMessage but record
        // unparseable payloads under a synthetic shape so tests can still inspect.
        sent.push({ __raw: data, __parseError: true } as unknown as ServerMessage);
      }
    }),
    _sent: sent,
  } as unknown as AuthenticatedWebSocket;
}

/** Parse all messages sent to a mock WS, typed against `ServerMessage`. */
export function sentMessages(ws: AuthenticatedWebSocket): ServerMessage[] {
  return (ws as unknown as { _sent: ServerMessage[] })._sent;
}

/**
 * Find first sent message by type. Returns `undefined` if not found.
 *
 * Use this for ABSENCE assertions (`expect(findSent(...)).toBeUndefined()`).
 * For PRESENCE assertions, prefer `findMessageOrFail` from
 * `@cryptoduels/shared/src/testing/find-message.js` — it throws with a useful
 * diagnostic and narrows to the specific variant.
 */
export function findSent<T extends ServerMessage['type']>(
  ws: AuthenticatedWebSocket,
  type: T,
): Extract<ServerMessage, { type: T }> | undefined {
  return sentMessages(ws).find((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
}
