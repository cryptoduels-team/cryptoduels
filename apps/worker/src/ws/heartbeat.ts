/**
 * WebSocket heartbeat — server-initiated ping/pong every 30s.
 *
 * 1 missed pong = terminate() — conservative, detects zombie connections fast.
 * Browsers respond to protocol-level pings automatically (RFC 6455).
 */

import { WebSocket } from 'ws';
import { logger } from '../logger.js';
import type { SessionManager } from './sessions.js';

const HEARTBEAT_INTERVAL_MS = 30_000; // 30 seconds

export class Heartbeat {
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly sessions: SessionManager) {}

  /** Start the heartbeat loop */
  start(): void {
    this.timer = setInterval(() => this.tick(), HEARTBEAT_INTERVAL_MS);
    this.timer.unref(); // Prevent timer from keeping process alive during shutdown
    logger.info('heartbeat:started', { intervalMs: HEARTBEAT_INTERVAL_MS });
  }

  /** Stop the heartbeat loop */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      logger.info('heartbeat:stopped');
    }
  }

  /** @internal Exposed for BDD testing. Use start()/stop() in production. */
  tick(): void {
    let terminated = 0;
    let pinged = 0;

    for (const ws of this.sessions.values()) {
      // Skip sockets that are not in OPEN state. Calling ping()/terminate()
      // on CONNECTING or CLOSING sockets emits a synchronous 'error' event
      // in ws@8.20.x — at chess rates this is rare noise, but for Pong's
      // 30 Hz traffic the reconnect window fires hundreds of these and
      // pollutes ws:socket_error. The connection's own close handler will
      // remove it from sessions; we let it transition naturally.
      if (ws.readyState !== WebSocket.OPEN) {
        continue;
      }

      if (!ws.isAlive) {
        ws.terminate();
        if (ws.address) {
          this.sessions.remove(ws.address);
        }
        terminated++;
        continue;
      }

      ws.isAlive = false;
      ws.ping();
      pinged++;
    }

    if (terminated > 0) {
      logger.info('heartbeat:terminated', { terminated, remaining: pinged });
    }
  }
}
