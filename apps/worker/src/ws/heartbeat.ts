/**
 * WebSocket heartbeat — server-initiated ping/pong every 30s.
 *
 * 1 missed pong = terminate() — conservative, detects zombie connections fast.
 * Browsers respond to protocol-level pings automatically (RFC 6455).
 */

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

  private tick(): void {
    let terminated = 0;
    let pinged = 0;

    for (const ws of this.sessions.values()) {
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
