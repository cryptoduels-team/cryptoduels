/**
 * Jitter utilities for worker operations.
 *
 * Provides deterministic random values for worker-only operations like
 * Redis key TTL jitter and exponential backoff randomization.
 */

import { randomInt } from 'node:crypto';

const DEFAULT_MAX_JITTER_SECONDS = 3;

/**
 * Add random jitter to a TTL value.
 *
 * @param ttlSeconds  — base TTL
 * @param maxJitter   — max extra seconds (default 3)
 * @returns           `ttlSeconds + random(0..maxJitter)`
 */
export function withJitter(ttlSeconds: number, maxJitter = DEFAULT_MAX_JITTER_SECONDS): number {
  return ttlSeconds + randomInt(0, maxJitter + 1);
}
