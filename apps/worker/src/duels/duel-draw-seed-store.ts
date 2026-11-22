/**
 * Pending draw-seed store — the free functions behind DuelStateManager's
 * draw-seed methods. Extracted from state.ts to pay the 400-line ratchet
 * (F3-G7): the record shape is a small map + a Redis hash mirror.
 *
 * Cross-process contract (JD-K-001): records carry BOTH replayHash and
 * requestedAt — the Redis-only readers (getPendingDrawSeed, recovery scan)
 * require requestedAt for the TTL check; without it a post-restart or
 * cross-instance read returns undefined and an agreed settlement drops with
 * missing_replay_hash.
 */
import type { Redis } from 'ioredis';
import { withJitter } from '../infra/jitter.js';
import { logger } from '../logger.js';
import { drawSeedKey, PENDING_DRAW_TTL_SECONDS } from './duel-draw-seed-key.js';
import type { PendingDrawSeed } from './state.js';

export const PENDING_DRAW_TTL_MS = 30 * 60 * 1000;

type PendingMap = Map<string, PendingDrawSeed>;

/** Persist a record to Redis for durability across restarts (best-effort). */
export async function persistPendingDrawSeed(
  redis: Redis | undefined,
  map: PendingMap,
  duelId: string,
  replayHash: `0x${string}`,
): Promise<void> {
  const requestedAt = Date.now();
  map.set(duelId, { replayHash, requestedAt });
  if (!redis) return;
  try {
    // Both fields in one HSET: the Redis-only readers (readPendingDrawSeed,
    // scanRedisPendingDrawSeeds) require requestedAt for the TTL check.
    await redis.hset(drawSeedKey(duelId), { replayHash, requestedAt: String(requestedAt) });
    await redis.expire(drawSeedKey(duelId), withJitter(PENDING_DRAW_TTL_SECONDS));
  } catch (err) {
    logger.warn('duel:state:redis_draw_seed_set_failed', {
      duelId,
      error: err instanceof Error ? err.message : String(err),
      note: 'Pending draw-seed persisted in memory only',
    });
  }
}

/** Read through Redis first (rehydrating the local map), then in-memory. */
export async function readPendingDrawSeed(
  redis: Redis | undefined,
  map: PendingMap,
  duelId: string,
): Promise<PendingDrawSeed | undefined> {
  if (redis) {
    try {
      const data = await redis.hgetall(drawSeedKey(duelId));
      if (data) {
        const replayHash = data.replayHash as `0x${string}` | undefined;
        const requestedAtStr = data.requestedAt;
        if (replayHash && requestedAtStr) {
          const requestedAt = Number(requestedAtStr);
          if (Date.now() - requestedAt > PENDING_DRAW_TTL_MS) {
            logger.warn('duel:state:draw_seed_expired', {
              duelId,
              ageMs: Date.now() - requestedAt,
              ttlMs: PENDING_DRAW_TTL_MS,
              note: 'Pending draw-seed expired — alert monitoring',
            });
            map.delete(duelId);
            redis.del(drawSeedKey(duelId)).catch(() => {});
            return undefined;
          }
          map.set(duelId, { replayHash, requestedAt });
          return { replayHash, requestedAt };
        }
      }
    } catch (err) {
      logger.warn('duel:state:redis_draw_seed_read_failed', {
        duelId,
        error: err instanceof Error ? err.message : String(err),
        note: 'Falling back to in-memory',
      });
    }
  }
  const rec = map.get(duelId);
  if (!rec) return undefined;
  if (Date.now() - rec.requestedAt > PENDING_DRAW_TTL_MS) {
    map.delete(duelId);
    return undefined;
  }
  return rec;
}

/** Clear both stores (after a successful resolve or settle). */
export async function clearPendingDrawSeedRecord(
  redis: Redis | undefined,
  map: PendingMap,
  duelId: string,
): Promise<void> {
  map.delete(duelId);
  if (!redis) return;
  try {
    await redis.del(drawSeedKey(duelId));
  } catch (err) {
    logger.warn('duel:state:redis_draw_seed_clear_failed', {
      duelId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
