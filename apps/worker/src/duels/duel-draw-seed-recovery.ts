/**
 * Standalone Redis scanning for pending draw-seed records.
 *
 * Extracted from DuelStateManager to keep the class under 400 lines.
 * Populates the provided in-memory map so callers can skip re-reading Redis.
 */

import type { Redis } from 'ioredis';
import { logger } from '../logger.js';
import { DRAW_SEED_KEY_PREFIX } from './duel-draw-seed-key.js';
import type { PendingDrawSeed } from './state.js';

/**
 * Scan Redis for pending draw-seed records that survived a restart.
 *
 * Populates the provided map with recovered entries for in-memory caching.
 */
export async function scanRedisPendingDrawSeeds(
  redis: Redis,
  ttlMs: number,
  pendingDrawSeed: Map<string, PendingDrawSeed>,
): Promise<Array<{ duelId: string; replayHash: `0x${string}`; requestedAt: number }>> {
  const results: Array<{
    duelId: string;
    replayHash: `0x${string}`;
    requestedAt: number;
  }> = [];

  try {
    // Use SCAN (not KEYS) to find matching keys without blocking Redis.
    // The cursor is opaque and may exceed Number.MAX_SAFE_INTEGER,
    // so keep it as a string throughout to avoid precision loss.
    let cursor = '0';
    do {
      const result: [string, string[]] = await redis.scan(
        cursor,
        'MATCH',
        `${DRAW_SEED_KEY_PREFIX}*`,
        'COUNT',
        100,
      );
      // Convert with String() so both numeric and string cursors resolve correctly.
      cursor = String(result[0]);
      const keys = result[1];

      for (const key of keys) {
        const duelId = key.replace(DRAW_SEED_KEY_PREFIX, '');
        if (!duelId) continue;

        const data = await redis.hgetall(key);
        if (data?.replayHash && data.requestedAt) {
          const replayHash = data.replayHash as `0x${string}`;
          const requestedAt = Number(data.requestedAt);

          // Skip expired entries — already covered by TTL, but explicit check
          if (Date.now() - requestedAt > ttlMs) {
            logger.info('duel:state:draw_seed_expired_on_scan', {
              duelId,
              ageMs: Date.now() - requestedAt,
              note: 'Skipped expired draw-seed during recovery scan',
            });
            await redis.del(key).catch(() => {});
            continue;
          }

          results.push({ duelId, replayHash, requestedAt });
          // Populate in-memory cache
          pendingDrawSeed.set(duelId, { replayHash, requestedAt });
        }
      }
    } while (cursor !== '0');
  } catch (err) {
    logger.error('duel:state:scan_redis_failed', {
      error: err instanceof Error ? err.message : String(err),
      note: 'Recovery scan failed — pending draw-seeds will be missed on restart',
    });
  }

  return results;
}
