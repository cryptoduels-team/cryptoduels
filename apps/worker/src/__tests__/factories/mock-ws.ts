/**
 * Shared mock WebSocket factories for worker tests.
 *
 * Creates AuthenticatedWebSocket mocks with message tracking.
 */

import { vi } from 'vitest';
import type { AuthenticatedWebSocket } from '../../ws/types.js';
import { PLAYER_A } from './constants.js';

/**
 * Create a mock AuthenticatedWebSocket with message tracking.
 *
 * Tracks all sent messages in an internal `_sent` array accessible
 * via `sentMessages(ws)` and `findSent(ws, type)`.
 */
export function makeWs(address: `0x${string}` = PLAYER_A): AuthenticatedWebSocket {
  const sent: any[] = [];
  return {
    address,
    authenticated: true,
    connectedAt: Date.now(),
    isAlive: true,
    rateLimitViolations: 0,
    readyState: 1, // WebSocket.OPEN
    send: vi.fn((data: string) => {
      try {
        sent.push(JSON.parse(data));
      } catch {
        sent.push({ __raw: data, __parseError: true });
      }
    }),
    _sent: sent,
  } as unknown as AuthenticatedWebSocket;
}

/** Parse all messages sent to a mock WS */
export function sentMessages(ws: AuthenticatedWebSocket): any[] {
  return (ws as any)._sent;
}

/** Find first sent message by type */
export function findSent(ws: AuthenticatedWebSocket, type: string): any | undefined {
  return sentMessages(ws).find((m: any) => m.type === type);
}
