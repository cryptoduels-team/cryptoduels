/**
 * Key pattern and TTL for pending draw-seed records in Redis.
 *
 * These values are internal to the draw-seed subsystem but referenced from
 * DuelStateManager and the recovery scan.
 */

/**
 * Key pattern for pending draw-seed records.
 * `pending-draw-seed:{duelId}` — prefix `cryptoduels:` is managed by the
 * Redis client config.
 */
export function drawSeedKey(duelId: string): string {
  return `pending-draw-seed:${duelId}`;
}

/** TTL for pending draw-seed records in Redis (30 min). */
export const PENDING_DRAW_TTL_SECONDS = 30 * 60;
