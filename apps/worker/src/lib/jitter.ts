/**
 * TTL jitter for Redis key expiration.
 *
 * When multiple workers set the same TTL on keys (e.g. balance cache), they
 * all expire at the same moment if the TTL matches exactly.  That creates a
 * **thundering herd** — N concurrent cache misses hitting the same upstream.
 *
 * `withJitter(ttl, [maxJitter])` adds a random offset (default 0–3 s) so that
 * expiry times are spread across a window, reducing concurrent misses.
 *
 * @see .opencode/skills/caching-strategies/SKILL.md §4 — TTL Strategy
 */
import { randomInt } from 'node:crypto';

const DEFAULT_MAX_JITTER_SECONDS = 3;

/**
 * Add random jitter to a TTL value.
 *
 * @param ttlSeconds  — base TTL
 * @param maxJitter   — max extra seconds (default 3)
 * @returns           `ttlSeconds + random(0..maxJitter)`
 *
 * Example:
 * ```ts
 * const ttl = withJitter(300)   // 300–303 s
 * await redis.set(key, val, 'EX', ttl)
 * ```
 */
export function withJitter(ttlSeconds: number, maxJitter = DEFAULT_MAX_JITTER_SECONDS): number {
  return ttlSeconds + randomInt(0, maxJitter + 1);
}
