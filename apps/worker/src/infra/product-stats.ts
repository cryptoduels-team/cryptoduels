/**
 * Product stats — the daily resolved-duel counter and its keys.
 *
 * This module owns one of the four figures the lobby ticker renders: RESUELTOS
 * HOY. The other three — duels in play, queue depth, escrow and average
 * latency — are assembled by the health endpoint from its dependency
 * injectors, and the wire contract for all of them lives in
 * `packages/shared/src/schemas/product-stats.ts`.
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

/** Public, non-sensitive product counters. The wire contract lives in shared. */
export type { ProductStats } from '@cryptoduels/shared/schemas/product-stats';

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

/**
 * USDC locked in escrow across the live duels, in whole USDC.
 *
 * Each active duel holds **both** stakes, not one: the Vault does
 * `totalEscrow += amount * 2` on creation and the pot is `amount * 2`, while
 * `entryAmount` is what a single player put in. Summing it once would advertise
 * half the money actually locked — a duel of 1.000 USDC reported as 500.
 *
 * The whole-unit truncation is deliberate: the ticker renders whole USDC, and a
 * figure that caches a fractional remainder it never shows would be noise.
 */
export function escrowFromDuels(duels: Iterable<{ entryAmount: bigint }>): number {
  let total = 0n;
  for (const duel of duels) total += duel.entryAmount * 2n;
  return Number(total / 1_000_000n);
}
