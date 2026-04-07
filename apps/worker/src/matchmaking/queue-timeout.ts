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

const pendingTimeouts = new Map<string, ReturnType<typeof setTimeout>>();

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

  const timer = setTimeout(() => {
    pendingTimeouts.delete(address);
    onTimeout().catch((err) => {
      logger.error('queue_timeout:callback_error', { address, error: String(err) });
    });
  }, timeoutMs);

  // Do not keep the process alive just for the timeout
  if (timer.unref) timer.unref();

  pendingTimeouts.set(address, timer);
  logger.debug('queue_timeout:started', { address, timeoutMs });
}

/** Cancel a pending timeout for a player (match found, left queue, disconnected). */
export function cancelQueueTimeout(address: string): void {
  const timer = pendingTimeouts.get(address);
  if (timer) {
    clearTimeout(timer);
    pendingTimeouts.delete(address);
    logger.debug('queue_timeout:cancelled', { address });
  }
}

/** Cancel all pending timeouts (graceful shutdown, test cleanup). */
export function cancelAllQueueTimeouts(): void {
  for (const timer of pendingTimeouts.values()) clearTimeout(timer);
  pendingTimeouts.clear();
}
