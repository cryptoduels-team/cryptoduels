/**
 * Product stats — the public counters the lobby ticker renders.
 *
 * Design rationale (scale):
 *   - `resolved` is a durable Redis counter incremented in the same pipeline
 *     that appends to the activity feed, so it costs no extra round-trip and
 *     stays correct across worker restarts and multiple instances. An
 *     in-process counter would be per-instance and would drift under a rolling
 *     deploy — exactly the case this platform is built for.
 *   - The other three values (online, queued, activeDuels) already exist as
 *     worker deps and are read from Redis-backed state, so they are not
 *     duplicated here.
 *   - Reads fail closed: a missing counter means "we do not know", which the
 *     UI must not paint as a zero (design/HANDOFF-v2.md §6.7 — an invented
 *     number on a money platform is trust debt).
 */

import type { Redis } from 'ioredis';

/** Redis key holding the all-time count of resolved duels. */
export const RESOLVED_DUELS_KEY = 'cryptoduels:stats:duels_resolved';

/** Public, non-sensitive product counters served to the lobby ticker. */
export interface ProductStats {
  /** Connected players right now. */
  readonly online: number;
  /** Players waiting in a matchmaking queue. */
  readonly queued: number;
  /** Duels currently in progress. */
  readonly activeDuels: number;
  /** Duels resolved since the counter was introduced. */
  readonly resolvedDuels: number;
}

/**
 * Read the all-time resolved-duel counter.
 *
 * Returns null when the counter does not exist yet, so callers can fail closed
 * instead of reporting a fabricated zero.
 */
export async function readResolvedDuels(redis: Redis): Promise<number | null> {
  const raw = await redis.get(RESOLVED_DUELS_KEY);
  if (raw === null) return null;

  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0) return null;
  return value;
}
