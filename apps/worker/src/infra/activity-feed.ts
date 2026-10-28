/**
 * Activity feed — producer for recent duel-resolution events.
 *
 * Scale rationale:
 *   - Write: LPUSH + LTRIM is O(1) per duel resolution (bounded by a hard cap).
 *   - Memory: at most 50 entries × ~200 bytes each ≈ 10 KB max.
 *   - Read: single LRANGE, safe at tens of thousands of concurrent players.
 *   - Fail-open: any Redis error is caught and logged — a dead feed must
 *     never break the duel resolution pipeline.
 *
 * Privacy boundary (public by design):
 *   Addresses and prizes are on-chain-public. No VRF seed, no fee breakdown
 *   beyond the prize field. Intended for social-proof dashboards.
 */

import type { ResolvedDuelActivity } from '@cryptoduels/shared/types/activity';
import type { Redis } from 'ioredis';
import {
  RESOLVED_DUELS_KEY,
  RESOLVED_TODAY_TTL_SECONDS,
  resolvedTodayKey,
} from './product-stats.js';

// ── Constants ─────────────────────────────────────────────────────────

/** Redis key for the recent activity feed stack. */
export const ACTIVITY_KEY = 'cryptoduels:activity:recent';

/** Maximum number of entries retained (oldest evicted via LTRIM). */
export const ACTIVITY_MAX_ENTRIES = 50;

// ── Logger-like shim (works with pino logger or mock) ────────────────

/** Minimal logger interface consumed by this module. */
export interface LoggerLike {
  warn: (action: string, details?: Record<string, unknown>) => void;
}

// ── Producer ──────────────────────────────────────────────────────────

/**
 * Record a resolved-duel activity entry.
 *
 * Uses a Redis pipeline (MULTI/EXEC) for LPUSH + LTRIM in a single round-trip.
 * Fail-open: any Redis error is caught, logged at warn (structured JSON),
 * and silently swallowed — never thrown to the duel pipeline.
 *
 * @param redis   - The Redis client (singleton).
 * @param entry   - The activity record to append.
 * @param logger  - Structured logger; defaults to a no-op.
 */
export async function recordResolvedDuelActivity(
  redis: Redis,
  entry: ResolvedDuelActivity,
  logger: LoggerLike = { warn: () => {} },
): Promise<void> {
  try {
    const pipe = redis.pipeline();
    pipe.lpush(ACTIVITY_KEY, JSON.stringify(entry));
    pipe.ltrim(ACTIVITY_KEY, 0, ACTIVITY_MAX_ENTRIES - 1);
    // Same pipeline, same round-trip: the durable counter the lobby ticker
    // reads. Monotonic and multi-instance safe (product-stats.ts).
    pipe.incr(RESOLVED_DUELS_KEY);
    // Daily figure for the ticker. EXPIRE keeps Redis from accumulating one
    // key per day forever; two days is enough to read yesterday at midnight.
    const todayKey = resolvedTodayKey();
    pipe.incr(todayKey);
    pipe.expire(todayKey, RESOLVED_TODAY_TTL_SECONDS);
    await pipe.exec();
  } catch (err) {
    logger.warn('activity-feed:record_failed', {
      error: err instanceof Error ? err.message : String(err),
      duelId: entry.duelId,
    });
    // Fail-open — never rethrow.
  }
}

// ── Consumer ──────────────────────────────────────────────────────────

/**
 * Read recent activity entries from the feed.
 *
 * Uses LRANGE with defensive JSON parsing — malformed entries are
 * skipped (warn-logged, counted) and never thrown.
 *
 * @param redis  - The Redis client.
 * @param limit  - Max entries to return (default 20).
 * @returns Resolved activity entries, or [] on Redis error.
 */
export async function readRecentActivity(
  redis: Redis,
  limit = 20,
): Promise<ResolvedDuelActivity[]> {
  try {
    const raw = await redis.lrange(ACTIVITY_KEY, 0, limit - 1);
    const results: ResolvedDuelActivity[] = [];
    let malformedCount = 0;
    for (const item of raw) {
      try {
        results.push(JSON.parse(item) as ResolvedDuelActivity);
      } catch {
        malformedCount++;
      }
    }
    if (malformedCount > 0) {
      // Must construct a logger-like object — we log only when needed.
      const _logger: LoggerLike = {
        warn:
          typeof console !== 'undefined'
            ? (action, details) =>
                console.warn(
                  JSON.stringify({
                    action,
                    timestamp: new Date().toISOString(),
                    ...details,
                  }),
                )
            : () => {},
      };
      _logger.warn('activity-feed:malformed_entries_skipped', { count: malformedCount });
    }
    return results;
  } catch {
    // Fail-closed — return empty array, never throw.
    return [];
  }
}
