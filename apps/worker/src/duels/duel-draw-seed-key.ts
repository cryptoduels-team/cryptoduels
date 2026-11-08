/**
 * Key pattern and TTL for pending draw-seed records in Redis.
 *
 * These values are internal to the draw-seed subsystem but referenced from
 * DuelStateManager and the recovery scan.
 */

/**
 * Key prefix for pending draw-seed records.
 *
 * Exported because the recovery scan matches on it: a second literal for the same key is how
 * a scanner silently stops finding anything. The `cryptoduels:` segment is written here, not
 * by the client — `getRedisClient` does not configure `keyPrefix`, so a key without it lives
 * outside the namespace that `SCAN cryptoduels:*` can audit.
 */
export const DRAW_SEED_KEY_PREFIX = 'cryptoduels:draw-seed:pending:';

export function drawSeedKey(duelId: string): string {
  return `${DRAW_SEED_KEY_PREFIX}${duelId}`;
}

/** TTL for pending draw-seed records in Redis (30 min). */
export const PENDING_DRAW_TTL_SECONDS = 30 * 60;
