/**
 * Product stats wire format — one definition, three consumers.
 *
 * The lobby ticker, the `/api/stats` proxy and the worker's `/statsz` endpoint
 * all exchange this shape. Before this file existed the interface was declared
 * three times and the numeric guard was hand-written three times, so a field
 * added in one place compiled cleanly in the others and only failed at
 * runtime. One schema removes that class of bug entirely.
 *
 * Rules encoded here, all of them about not lying to a player:
 *   - Counts are non-negative safe integers. A fractional, negative or
 *     oversized value is a corrupt counter, not a number to render.
 *   - `escrowUsdc` and `avgResolutionMs` are nullable because "not measured
 *     yet" and "zero" are different facts. Collapsing them would let the UI
 *     paint a confident zero it does not have (design/HANDOFF-v2.md §6.7).
 */

import { z } from 'zod';

/** A count the UI can render without inventing precision. */
const countSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

/** Public, non-sensitive product counters served to the lobby ticker. */
export const productStatsSchema = z.object({
  /** Duels currently in progress. */
  activeDuels: countSchema,
  /** Players waiting in a matchmaking queue right now. */
  queued: countSchema,
  /** USDC locked in escrow for those duels, or null when not reported. */
  escrowUsdc: countSchema.nullable(),
  /** Duels resolved since midnight. */
  resolvedToday: countSchema,
  /** Mean resolution latency in milliseconds, or null when never measured. */
  avgResolutionMs: countSchema.nullable(),
});

export type ProductStats = z.infer<typeof productStatsSchema>;

/** Envelope returned by `/statsz` and by `/api/stats`. */
export const statsResponseSchema = z.object({
  timestamp: z.number().int().nonnegative(),
  stats: productStatsSchema,
});

export type StatsResponse = z.infer<typeof statsResponseSchema>;

/**
 * Validate a value coming off the wire. Returns null for anything that does not
 * match, so callers cannot accidentally render a half-parsed counter.
 */
export function parseStatsResponse(value: unknown): StatsResponse | null {
  const parsed = statsResponseSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
