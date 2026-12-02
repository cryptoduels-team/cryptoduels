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

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import type { Redis } from 'ioredis';
import { logger } from '../logger.js';
import {
  PLAYER_KEY,
  QUEUE_KEY,
  TIMEOUT_COUNTER_KEY,
  TIMEOUT_COUNTER_TTL_MS,
} from './redis-queue-keys.js';

// ── Timer Map ──────────────────────────────────────────────────────────

export const MAX_REARM_RETRIES = 3;

interface TimeoutEntry {
  timer: ReturnType<typeof setTimeout>;
  retries: number;
}

const pendingTimeouts = new Map<string, TimeoutEntry>();

// ── Exhaustion Handler ─────────────────────────────────────────────────

type ExhaustionHandler = (address: string) => void;

let exhaustionHandler: ExhaustionHandler | undefined;

/**
 * Set a callback that fires when all re-arm retries are exhausted for a player.
 * This prevents players from being stuck in limbo after repeated failures.
 */
export function setExhaustionHandler(handler: ExhaustionHandler): void {
  exhaustionHandler = handler;
}

/**
 * Alias for setExhaustionHandler — matches the test expectation for
 * 'onTimeoutExhausted' in the module exports.
 */
export const onTimeoutExhausted = setExhaustionHandler;

// ── Inspection API ─────────────────────────────────────────────────────

/** Check if a player has an active pending timeout. */
export function hasPendingTimeout(address: string): boolean {
  return pendingTimeouts.has(address);
}

/** Get the number of pending timeouts (useful for leak detection in tests). */
export function getPendingTimeoutCount(): number {
  return pendingTimeouts.size;
}

// ── Core ───────────────────────────────────────────────────────────────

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
        const currentRetries = (entry?.retries ?? retries) + 1;
        if (currentRetries >= MAX_REARM_RETRIES) {
          pendingTimeouts.delete(address);
          logger.error('queue_timeout:rearm_exhausted', { address, retries: currentRetries });
          if (exhaustionHandler) {
            exhaustionHandler(address);
          }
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

/**
 * Cancel and restart a queue timeout for a player (on reconnect).
 * Cancels any existing timeout and starts a fresh one.
 */
export function restartQueueTimeout(
  address: string,
  callback: () => Promise<void>,
  durationMs: number,
): void {
  cancelQueueTimeout(address);
  startQueueTimeout(address, callback, durationMs);
}

/** Cancel all pending timeouts (graceful shutdown, test cleanup). */
export function cancelAllQueueTimeouts(): void {
  for (const entry of pendingTimeouts.values()) clearTimeout(entry.timer);
  pendingTimeouts.clear();
}

// ── Queue Timeout Tier Map ─────────────────────────────────────────────

/** Tier (USDC entry amount) → queue timeout in seconds. Default tier (100) maps to 60s. */
export const QUEUE_TIMEOUT_S: Readonly<Record<number, number>> = Object.freeze({
  1: 30,
  5: 45,
  10: 60,
  50: 120,
  100: 60,
});

const DEFAULT_QUEUE_TIMEOUT_S = 60;

/** Look up timeout for a tier, falling back to default. */
export function getQueueTimeout(tierUsdc: number): number {
  return QUEUE_TIMEOUT_S[tierUsdc] ?? DEFAULT_QUEUE_TIMEOUT_S;
}

// ── Stale Entry Expiry ─────────────────────────────────────────────────

/**
 * Remove players who have waited longer than their tier's timeout.
 * Removes them from the sorted set and notifies via session callback.
 *
 * @param redis — Redis client
 * @param gameType — Game type bucket
 * @param tierUsdc — Tier (entry amount in USDC) for timeout lookup
 * @param notifyPlayer — Optional callback to notify removed player
 */
export async function expireStaleQueueEntries(
  redis: Redis,
  gameType: GameType | undefined,
  tierUsdc: number,
  notifyPlayer?: (address: string, message: ServerMessage) => void,
  botOffer?: (address: string, tier: number, gameType: GameType | undefined) => void,
): Promise<void> {
  const queueKey = QUEUE_KEY(tierUsdc, gameType);
  const timeoutMs = getQueueTimeout(tierUsdc) * 1000;
  const cutoff = Date.now() - timeoutMs;

  // Find entries with score (joinedAt) before the cutoff
  const stale = await redis.zrangebyscore(queueKey, '-inf', String(cutoff));

  if (stale.length === 0) return;

  const pipeline = redis.pipeline();
  for (const addr of stale) {
    pipeline.zrem(queueKey, addr);
    pipeline.del(PLAYER_KEY(addr));
    // Bad-behavior counter (lichess-pool-study §5.4): a player with ≥ 2
    // timeouts in 24 h gets a narrower rating window (±150) on re-join.
    // INCR + PEXPIRE ride the same pipeline — the counter is a heuristic,
    // so per-key atomicity (no Lua) is not required here.
    pipeline.incr(TIMEOUT_COUNTER_KEY(addr));
    pipeline.pexpire(TIMEOUT_COUNTER_KEY(addr), TIMEOUT_COUNTER_TTL_MS);
  }
  await pipeline.exec();

  for (const addr of stale) {
    const msg: ServerMessage = {
      type: 'queue:timeout',
      payload: { tier: tierUsdc, gameType },
    };
    notifyPlayer?.(addr, msg);
    botOffer?.(addr, tierUsdc, gameType);
    logger.debug('mm:expired_stale_entry', { address: addr, tier: tierUsdc });
  }
}
