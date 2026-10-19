/**
 * WebSocket heartbeat — server-initiated ping/pong every 30s.
 *
 * 1 missed pong = ws.close(HEARTBEAT_TIMEOUT, reason), then terminate() after
 * 1 s if the client has not responded — gives browsers time to process the
 * close frame (RFC 6455 §5.5.1) before the TCP socket is ripped away.
 * Browsers respond to protocol-level pings automatically (RFC 6455).
 */

import { WebSocket } from 'ws';
import { logger } from '../logger.js';
import { CLOSE_CODES } from './close-codes.js';
import type { SessionManager } from './sessions.js';

const HEARTBEAT_INTERVAL_MS = 30_000; // 30 seconds
const HEARTBEAT_TERM_DELAY_MS = 1_000; // 1 second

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

  /**
   * @internal Exposed for BDD testing. Use start()/stop() in production.
   *
   * On a missed pong: send a close frame with the HEARTBEAT_TIMEOUT code so
   * clients can distinguish a policy timeout (4004) from an unexplained
   * disconnection (1006).  Then schedule a forced terminate() after 1 s —
   * this is a safety net for clients that ignore close frames; browsers that
   * honour RFC 6455 §5.5.1 will have already closed the socket by then.
   */
  tick(): void {
    let terminated = 0;
    let pinged = 0;

    for (const ws of this.sessions.values()) {
      // Skip sockets that are already CLOSED. Any other state (OPEN,
      // CONNECTING, CLOSING) must go through the heartbeat logic so that
      // sockets stuck in CLOSING (after ws.close() but before the client
      // completes the handshake) get forcefully terminated.
      if (ws.readyState === WebSocket.CLOSED) {
        continue;
      }

      // A socket can close between the state read above and the write below,
      // and the ws library throws instead of returning false. One dead socket
      // must not take down the heartbeat timer — and with it every other
      // connection — so each socket is isolated.
      try {
        if (!ws.isAlive) {
          // Send a close frame with the heartbeat timeout code so the client
          // knows *why* the connection is closing (RFC 6455 §7.4.1).
          ws.close(CLOSE_CODES.HEARTBEAT_TIMEOUT, 'heartbeat timeout');
          // Schedule forced termination — safety net for clients that ignore
          // the close frame. Browsers honouring RFC 6455 §5.5.1 will have
          // already closed by then.
          // After ws.close() the socket transitions to CLOSING, so the guard
          // must be `!== CLOSED` (not just `=== OPEN || CONNECTING`) so
          // terminate() fires for CLOSING sockets too.
          // Use .unref() so the timeout cannot hold the process open during
          // shutdown — the heartbeat timer itself is already unreferred by start().
          const termTimer = setTimeout(() => {
            if (ws.readyState !== WebSocket.CLOSED) {
              ws.terminate();
            }
          }, HEARTBEAT_TERM_DELAY_MS);
          termTimer.unref?.();
          if (ws.address) {
            this.sessions.remove(ws.address);
          }
          terminated++;
          continue;
        }

        ws.isAlive = false;
        ws.ping();
        pinged++;
      } catch (error) {
        logger.warn('heartbeat:socket_failed', {
          address: ws.address,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    if (terminated > 0) {
      logger.info('heartbeat:terminated', { terminated, remaining: pinged });
    }
  }
}
