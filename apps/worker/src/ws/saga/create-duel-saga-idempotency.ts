/**
 * Idempotency helpers for the createDuel saga.
 *
 * Dedupes eventKey processing with Redis SISMEMBER/SADD/SREM or in-memory Set fallback.
 * Extracted from create-duel-saga.ts to stay under the 400-line convention.
 */

import type { Redis } from 'ioredis';
import { withJitter } from '@cryptoduels/shared/src/lib/jitter.js';
import { logger } from '../../logger.js';

/** Module-level set of processed event keys for idempotency.
 * In production this is backed by Redis (SISMEMBER/SADD/SREM) with a 7-day TTL.
 * The in-memory fallback (used when Redis is unavailable) evicts after
 * MAX_EVENT_KEYS entries to prevent unbounded growth. */
const processedEventKeys = new Set<string>();
const MAX_EVENT_KEYS = 10_000;
export const PROCESSED_EVENTS_KEY = 'saga:processed-events';
const PROCESSED_EVENTS_TTL_SECONDS = 7 * 24 * 3600; // 604800

/**
 * Monotonically increasing counter for unique event keys.
 * Increments on every call to generateMatchEventKey, ensuring unique keys
 * even when Date.now() is frozen by vi.useFakeTimers() in tests.
 */
let matchSequenceCounter = 0;

/** Reset sequence counter — for testing only. */
export function resetMatchSequenceCounter(): void {
  matchSequenceCounter = 0;
}

/**
 * Generate a unique event key for match deduplication.
 *
 * Includes a monotonic counter so the same player pair playing multiple games
 * (play-again flow) gets unique keys per match attempt. Without this,
 * the idempotency check dedupes the second match as "already processed"
 * because the player addresses + gameType + tierId are identical.
 *
 * The key is still deterministic enough for debugging (sorted addresses,
 * game type, tier) but unique per attempt for dedup safety.
 */
export function generateMatchEventKey(
  p1: `0x${string}`,
  p2: `0x${string}`,
  gameType: number,
  tierId: number,
): string {
  const [first, second] = [p1.toLowerCase(), p2.toLowerCase()].sort();
  return `match:${first}:${second}:${gameType}:${tierId}:${++matchSequenceCounter}`;
}

export async function isAlreadyProcessed(eventKey: string, redis?: Redis): Promise<boolean> {
  if (redis) {
    return (await redis.sismember(PROCESSED_EVENTS_KEY, eventKey)) === 1;
  }
  return processedEventKeys.has(eventKey);
}

export async function markProcessed(eventKey: string, redis?: Redis): Promise<void> {
  if (redis) {
    // Use pipeline for atomic SADD + EXPIRE — prevents unbounded set growth on crash between calls
    const pipeline = redis.pipeline();
    pipeline.sadd(PROCESSED_EVENTS_KEY, eventKey);
    pipeline.expire(PROCESSED_EVENTS_KEY, withJitter(PROCESSED_EVENTS_TTL_SECONDS));
    await pipeline.exec();
    return;
  }
  if (processedEventKeys.size > MAX_EVENT_KEYS) {
    // Evict oldest half — simple FIFO approximation
    const entries = Array.from(processedEventKeys);
    entries.slice(0, entries.length / 2).forEach((k) => {
      processedEventKeys.delete(k);
    });
  }
  processedEventKeys.add(eventKey);
}

export async function removeProcessed(eventKey: string, redis?: Redis): Promise<void> {
  if (redis) {
    await redis.srem(PROCESSED_EVENTS_KEY, eventKey).catch((err) => {
      logger.warn('saga:dedup:srem_failed', { eventKey, error: errorMsg(err) });
    });
  }
  processedEventKeys.delete(eventKey);
}

/** Reset processed event keys AND the match sequence counter. For testing only. */
export function resetProcessedEventKeys(): void {
  processedEventKeys.clear();
  resetMatchSequenceCounter();
}

/** Extract error message from unknown catch value */
export function errorMsg(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
