/**
 * Player session map — Map<address, WebSocket>.
 *
 * 1 session per address. Reconnect closes previous session with 4002.
 * notifyPlayers stringifies once, sends to all (avoids repeated serialization).
 */

import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import { WebSocket } from 'ws';
import { logger } from '../logger.js';
import { CLOSE_CODES } from './close-codes.js';
import type { AuthenticatedWebSocket } from './types.js';

/** Skip non-critical sends when outbound buffer exceeds 64KB */
const BACKPRESSURE_THRESHOLD = 64 * 1024;

export class SessionManager {
  private readonly sessions = new Map<`0x${string}`, AuthenticatedWebSocket>();

  /** Register a new session. Closes previous session for the same address with 4002. */
  register(address: `0x${string}`, ws: AuthenticatedWebSocket): void {
    const existing = this.sessions.get(address);
    if (existing && existing.readyState === WebSocket.OPEN) {
      logger.info('session:replaced', { address });
      existing.close(CLOSE_CODES.SESSION_REPLACED, 'New session opened');
    }
    this.sessions.set(address, ws);
    logger.info('session:registered', { address, online: this.sessions.size });
  }

  /** Remove a session by address */
  remove(address: `0x${string}`): void {
    this.sessions.delete(address);
    logger.debug('session:removed', { address, online: this.sessions.size });
  }

  /** Get a session by address */
  get(address: `0x${string}`): AuthenticatedWebSocket | undefined {
    return this.sessions.get(address);
  }

  /** Send a message to a single player. Returns false if not connected or backpressured. */
  notifyPlayer(address: `0x${string}`, payload: ServerMessage): boolean {
    const ws = this.sessions.get(address);
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    if (ws.bufferedAmount > BACKPRESSURE_THRESHOLD) {
      logger.warn('ws:backpressure', { address, buffered: ws.bufferedAmount });
      return false;
    }
    ws.send(JSON.stringify(payload));
    return true;
  }

  /** Send the same message to multiple players. Stringifies once. */
  notifyPlayers(addresses: `0x${string}`[], payload: ServerMessage): void {
    const msg = JSON.stringify(payload);
    for (const addr of addresses) {
      const ws = this.sessions.get(addr);
      if (ws && ws.readyState === WebSocket.OPEN && ws.bufferedAmount <= BACKPRESSURE_THRESHOLD) {
        ws.send(msg);
      }
    }
  }

  /** Number of online sessions */
  get onlineCount(): number {
    return this.sessions.size;
  }

  /** Iterate all sessions — used by heartbeat and shutdown */
  values(): IterableIterator<AuthenticatedWebSocket> {
    return this.sessions.values();
  }

  /** All session entries — used by shutdown drain */
  entries(): IterableIterator<[`0x${string}`, AuthenticatedWebSocket]> {
    return this.sessions.entries();
  }

  /** Close all sessions with a given code */
  closeAll(code: number, reason: string): void {
    for (const [_addr, ws] of this.sessions) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(code, reason);
      }
    }
    this.sessions.clear();
    logger.info('session:closed_all', { code, reason });
  }
}
