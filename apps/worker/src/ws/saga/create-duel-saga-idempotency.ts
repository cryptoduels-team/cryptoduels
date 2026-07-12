/**
 * Idempotency helpers for the createDuel saga.
 *
 * Dedupes eventKey processing with Redis SISMEMBER/SADD/SREM or in-memory Set fallback.
 * Extracted from create-duel-saga.ts to stay under the 400-line convention.
 */

import type { Redis } from 'ioredis';
import { logger } from '../../logger.js';

/** Module-level set of processed event keys for idempotency.
 * In production this is backed by Redis (SISMEMBER/SADD/SREM) with a 7-day TTL.
 * The in-memory fallback (used when Redis is unavailable) evicts after
 * MAX_EVENT_KEYS entries to prevent unbounded growth. */
const processedEventKeys = new Set<string>();
const MAX_EVENT_KEYS = 10_000;
export const PROCESSED_EVENTS_KEY = 'saga:processed-events';
const PROCESSED_EVENTS_TTL_SECONDS = 7 * 24 * 3600; // 604800

/** Deterministic event key for match deduplication. */
export function generateMatchEventKey(
  p1: `0x${string}`,
  p2: `0x${string}`,
  gameType: number,
  tierId: number,
): string {
  const [first, second] = [p1.toLowerCase(), p2.toLowerCase()].sort();
  return `match:${first}:${second}:${gameType}:${tierId}`;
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
    pipeline.expire(PROCESSED_EVENTS_KEY, PROCESSED_EVENTS_TTL_SECONDS);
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

/** Reset processed event keys. For testing only. */
export function resetProcessedEventKeys(): void {
  processedEventKeys.clear();
}

/** Extract error message from unknown catch value */
export function errorMsg(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}