/**
 * Product stats — the public counters the lobby ticker renders.
 *
 * The four figures come from the master design (frame 04, Ticker): EN JUEGO,
 * EN ESCROW, RESUELTOS and MEDIA. Each has a real source; none is invented.
 *
 * Design rationale (scale):
 *   - `resolved` is a durable Redis counter incremented in the same pipeline
 *     that appends to the activity feed, so it costs no extra round-trip and
 *     stays correct across restarts and multiple instances. An in-process
 *     counter would be per-instance and would drift under a rolling deploy —
 *     exactly the case this platform is built for.
 *   - The daily variant uses a date-suffixed key with a TTL: "resueltos hoy"
 *     must reset at midnight without a cron job, and the key must expire so
 *     Redis never accumulates one key per day forever.
 *   - `escrow` is summed from the live duels' entry amounts. Reading the Vault
 *     would be a chain round-trip per ticker refresh; the worker already holds
 *     the authoritative in-memory state.
 *   - `avgResolutionMs` is the mean of the resolution-latency histogram.
 *   - Reads fail closed: a missing counter means "we do not know", which the UI
 *     must not paint as a zero (design/HANDOFF-v2.md §6.7 — an invented number
 *     on a money platform is trust debt).
 */

import type { Redis } from 'ioredis';

/** Redis key holding the all-time count of resolved duels. */
export const RESOLVED_DUELS_KEY = 'cryptoduels:stats:duels_resolved';

/** Redis key holding today's resolved-duel count. */
export function resolvedTodayKey(now = new Date()): string {
  return `cryptoduels:stats:duels_resolved:${now.toISOString().slice(0, 10)}`;
}

/** Two days: long enough to read yesterday's number, short enough to expire. */
export const RESOLVED_TODAY_TTL_SECONDS = 2 * 24 * 60 * 60;

/** Public, non-sensitive product counters served to the lobby ticker. */
export interface ProductStats {
  /** Duels currently in progress. */
  readonly activeDuels: number;
  /** Players waiting in a matchmaking queue right now. */
  readonly queued: number;
  /** USDC locked in escrow for those duels, or null when not reported. */
  readonly escrowUsdc: number | null;
  /** Duels resolved since midnight. */
  readonly resolvedToday: number;
  /** Mean resolution latency in milliseconds, or null when never measured. */
  readonly avgResolutionMs: number | null;
}

/**
 * Read the daily resolved-duel counter.
 *
 * Returns null when the counter does not exist yet, so callers can fail closed
 * instead of reporting a fabricated zero.
 */
export async function readResolvedToday(redis: Redis, now = new Date()): Promise<number | null> {
  const raw = await redis.get(resolvedTodayKey(now));
  if (raw === null) return null;

  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0) return null;
  return value;
}
