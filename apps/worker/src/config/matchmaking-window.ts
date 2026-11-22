/**
 * Dynamic rating window config for matchmaking (lichess-pool-study §5.4).
 *
 * `RedisMatchmakingQueue` reads these at construction — the bootstrap builds
 * the queue without per-queue config — so this module owns the
 * env → defaults mapping for `MM_WIDEN_RATE` / `MM_WIDEN_CAP`. The full
 * schema in `env-schema.ts` validates both variables at worker startup; this
 * reader mirrors the schema defaults so the two cannot drift.
 *
 * Semantics:
 *  - `widenRate` — rating points the anchor's pairing window widens per
 *    second of wait: `widen = min(widenCap, waitSec × widenRate)`.
 *  - `widenCap` — max window widening in rating points. `0` is the kill
 *    switch: selection falls back to today's pure-FIFO pairing.
 */

import { parseSafeInt } from './env-schema.js';

/** Default widening rate: 2 rating points per second of anchor wait. */
export const MM_WIDEN_RATE_DEFAULT = 2;

/** Default widening cap in rating points (lichess §5.4: 0 = kill switch). */
export const MM_WIDEN_CAP_DEFAULT = 300;

/** Max candidates scanned per pairing attempt (lichess §5.3, K). */
export const MM_CANDIDATE_BATCH_DEFAULT = 32;

export interface MatchmakingWindowDefaults {
  widenRate: number;
  widenCap: number;
}

function envInt(value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const cleaned = value.trim().replace(/^['"]|['"]$/g, '');
  if (cleaned === '') return fallback;
  return parseSafeInt(cleaned);
}

/** Read the rating-window defaults from the environment. */
export function readMatchmakingWindowEnv(
  env: NodeJS.ProcessEnv = process.env,
): MatchmakingWindowDefaults {
  return {
    widenRate: envInt(env.MM_WIDEN_RATE, MM_WIDEN_RATE_DEFAULT),
    widenCap: envInt(env.MM_WIDEN_CAP, MM_WIDEN_CAP_DEFAULT),
  };
}
