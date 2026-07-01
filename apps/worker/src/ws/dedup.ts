/**
 * WebSocket message deduplication by correlationId.
 *
 * Prevents duplicate processing when clients reconnect and replay
 * messages, or when network issues cause redelivery.
 *
 * Uses Redis SET NX EX — atomic claim per playerId:correlationId.
 * Scope is per-player (NOT global) to avoid cross-player collisions.
 *
 * @see idempotency-patterns SKILL.md §WebSocket Message Dedup
 */

import type { Redis } from 'ioredis';

const WS_DEDUP_PREFIX = 'ws:dedup:';
const WS_DEDUP_TTL_SECONDS = 300; // 5 min — enough for reconnect window

/**
 * Returns true if this message is a duplicate (already seen).
 * Uses SET NX with TTL — atomic claim per playerId:correlationId.
 *
 * @param redis - Redis client instance
 * @param playerId - Authenticated player address (lowercase 0x...)
 * @param correlationId - Client-generated UUID for this message
 * @returns true if duplicate, false if first occurrence
 */
export async function isDuplicateWsMessage(
  redis: Redis,
  playerId: string,
  correlationId: string,
): Promise<boolean> {
  const key = `${WS_DEDUP_PREFIX}${playerId}:${correlationId}`;
  const claimed = await redis.set(key, '1', 'EX', WS_DEDUP_TTL_SECONDS, 'NX');
  return claimed === null; // null = key already exists = duplicate
}
