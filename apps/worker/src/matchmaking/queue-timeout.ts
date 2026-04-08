/**
 * Per-player max-wait timeout for matchmaking queue.
 *
 * When a player joins the queue and no match is found within maxQueueWaitMs,
 * the timeout fires: removes the player from the queue, cancels their bot
 * timer, and sends a queue:timeout notification.
 *
 * Pattern mirrors pendingTimers in bot.ts — module-level Map, .unref() on
 * all timers to avoid blocking graceful shutdown.
 */

import { logger } from '../logger.js';

// ── Timer Map ──────────────────────────────────────────────────────────

export const MAX_REARM_RETRIES = 3;

interface TimeoutEntry {
  timer: ReturnType<typeof setTimeout>;
  retries: number;
}

const pendingTimeouts = new Map<string, TimeoutEntry>();

/**
 * Start a max-wait timeout for a player in the matchmaking queue.
 * Idempotent: skips if a timeout is already active for this address.
 *
 * @param address - Player wallet address
 * @param onTimeout - Async callback invoked when timeout fires (cleanup + notify)
 * @param timeoutMs - Timeout duration in milliseconds
 */
export function startQueueTimeout(
  address: string,
  onTimeout: () => Promise<void>,
  timeoutMs: number,
): void {
  if (pendingTimeouts.has(address)) return;

  scheduleTimeout(address, onTimeout, timeoutMs, 0);
}

function scheduleTimeout(
  address: string,
  onTimeout: () => Promise<void>,
  timeoutMs: number,
  retries: number,
): void {
  const timer = setTimeout(() => {
    onTimeout()
      .then(() => {
        pendingTimeouts.delete(address);
      })
      .catch((err) => {
        logger.error('queue_timeout:callback_error', { address, error: String(err) });
        const entry = pendingTimeouts.get(address);
        const currentRetries = entry ? entry.retries + 1 : retries + 1;
        if (currentRetries >= MAX_REARM_RETRIES) {
          pendingTimeouts.delete(address);
          logger.error('queue_timeout:rearm_exhausted', { address, retries: currentRetries });
          return;
        }
        // Re-arm: delete current entry and reschedule
        pendingTimeouts.delete(address);
        scheduleTimeout(address, onTimeout, timeoutMs, currentRetries);
      });
  }, timeoutMs);

  // Do not keep the process alive just for the timeout
  if (timer.unref) timer.unref();

  pendingTimeouts.set(address, { timer, retries });
  logger.debug('queue_timeout:started', { address, timeoutMs });
}

/** Cancel a pending timeout for a player (match found, left queue, disconnected). */
export function cancelQueueTimeout(address: string): void {
  const entry = pendingTimeouts.get(address);
  if (entry) {
    clearTimeout(entry.timer);
    pendingTimeouts.delete(address);
    logger.debug('queue_timeout:cancelled', { address });
  }
}

/** Cancel all pending timeouts (graceful shutdown, test cleanup). */
export function cancelAllQueueTimeouts(): void {
  for (const entry of pendingTimeouts.values()) clearTimeout(entry.timer);
  pendingTimeouts.clear();
}
