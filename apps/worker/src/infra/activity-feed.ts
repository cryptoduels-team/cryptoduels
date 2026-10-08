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

// ── Module-level flag ─────────────────────────────────────────────────

let activityFeedEnabled = true;

/**
 * Toggle the activity feed producer at runtime.
 *
 * Default is `true` so the feed writes on boot.  Callers that want the feed
 * disabled (e.g. feature-flag off or test isolation) should call this first
 * and verify that `recordResolvedDuelActivity` becomes a no-op.
 */
export function setActivityFeedEnabled(enabled: boolean): void {
  activityFeedEnabled = enabled;
}

/**
 * Reset the activity feed flag back to its default (`true`).
 *
 * Call this in `beforeEach` when testing code that depends on the feed
 * being active, after other tests may have toggled it off.
 */
export function resetActivityFeedEnabled(): void {
  activityFeedEnabled = true;
}

// ── Constants ─────────────────────────────────────────────────────────

/** Redis key for the recent activity feed stack. */
export const ACTIVITY_KEY = 'cryptoduels:activity:recent';

/** Maximum number of entries retained (oldest evicted via LTRIM). */
export const ACTIVITY_MAX_ENTRIES = 50;

/** Redis key for the "initialized" flag — set on first successful write. */
export const ACTIVITY_INITIALIZED_KEY = 'cryptoduels:activity:initialized';

/** TTL for the initialization flag (24 h; refreshed on every successful write). */
const INITIALIZED_TTL_S = 86400;

// ── Logger interface ─────────────────────────────────────────────────

/** Structured logger consumed by this module (pino-compatible). */
export interface LoggerLike {
  warn: (action: string, details?: Record<string, unknown>) => void;
}

// ── Producer ──────────────────────────────────────────────────────────

/**
 * Record a resolved-duel activity entry.
 *
 * Uses a Redis pipeline (MULTI/EXEC) for LPUSH + LTRIM + INIT flag
 * in a single round-trip.  On first successful write the "initialized"
 * flag is set so consumers can distinguish a genuinely empty feed
 * (200 + []) from stale/unavailable data (503).
 *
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
  if (!activityFeedEnabled) return;
  try {
    const pipe = redis.pipeline();
    pipe.lpush(ACTIVITY_KEY, JSON.stringify(entry));
    pipe.ltrim(ACTIVITY_KEY, 0, ACTIVITY_MAX_ENTRIES - 1);
    // Set the "initialized" flag so consumers can distinguish a genuinely
    // empty feed from stale data.  Refreshed on every successful write so
    // it stays valid as long as the feed is alive.
    pipe.set(ACTIVITY_INITIALIZED_KEY, '1', 'EX', INITIALIZED_TTL_S);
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
 * Distinguishes LEGITIMATELY EMPTY (never written → 200 + `[]`)
 * from STALE/UNAVAILABLE (initialized but empty → caller treats as 503).
 *
 * Uses LRANGE with defensive JSON parsing — malformed entries are
 * skipped (warn-logged, counted) and never thrown.
 *
 * @param redis  - The Redis client.
 * @param limit  - Max entries to return (default 20).
 * @param logger - Optional structured logger; malformed entries are reported
 *                 through it (never `console.*`).
 * @returns Parsed entries, `[]` only when the feed was never written
 *          (legitimately empty), or `undefined` when the feed is stale or the
 *          store errored — callers must fail closed on `undefined`.
 */
export async function readRecentActivity(
  redis: Redis,
  limit = 20,
  logger?: LoggerLike,
): Promise<ResolvedDuelActivity[] | undefined> {
  try {
    // Read the initialization flag alongside the feed data.
    const [raw, initialized] = await Promise.all([
      redis.lrange(ACTIVITY_KEY, 0, limit - 1),
      redis.get(ACTIVITY_INITIALIZED_KEY),
    ]);

    // Feed is genuinely empty: never written (fresh start) → LEGITIMATELY
    // EMPTY.  Caller returns 200 with [] for social-proof dashboards.
    if (!initialized && raw.length === 0) {
      return [];
    }

    // Feed is stale: initialized but no entries → UNAVAILABLE.
    // Caller must NOT serve a stale 200 with [] to end users.
    if (initialized && raw.length === 0) {
      return undefined;
    }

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
      // Structured log via the injected logger — dropping corrupt entries
      // silently would hide feed decay from operators.
      logger?.warn('activity-feed:malformed_entries_skipped', { count: malformedCount });
    }
    return results;
  } catch {
    // An errored store is NOT a legitimately empty feed: returning [] here
    // would be served as 200 with an empty list and cached by the landing,
    // hiding the outage. `undefined` makes the route fail closed (503).
    return undefined;
  }
}
