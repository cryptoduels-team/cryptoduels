/**
 * Idempotency helpers for the createDuel saga.
 *
 * Dedupes eventKey processing with an atomic Redis SADD claim, or an in-memory
 * Set when Redis is not wired.
 * Extracted from create-duel-saga.ts to stay under the 400-line convention.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import { withJitter } from '../../infra/jitter.js';
import { logger, WideEvent } from '../../logger.js';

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

/**
 * Whether this caller won the event key. A boolean would let a call site invert
 * the meaning silently on a path that escrows duels; named outcomes read as what
 * they are.
 */
export type ClaimOutcome = 'claimed' | 'already-claimed';

/**
 * Claims an event key for this caller. Only `claimed` may proceed.
 *
 * The claim is the SADD reply, not a separate read: check-then-act lets two
 * concurrent callers both see "not processed" and both create a duel (two
 * operator txs, two escrowed pots for one on-chain event). Redis answers 1 only
 * to the writer that inserted the member, so the write itself is the lock.
 *
 * SADD and EXPIRE travel in one pipeline: a claim that lands without its TTL
 * leaves the set without expiry, and the durable window is the whole point.
 * A per-command error is thrown, never read as "already claimed": a resolved
 * pipeline reports failures inside its tuples, and treating those as a duplicate
 * would drop the matched pair's duel without a trace.
 */
export async function claimProcessed(eventKey: string, redis?: Redis): Promise<ClaimOutcome> {
  // A key this process already claimed stays claimed even if Redis never saw it:
  // a claim made while Redis was down is not in the set, so after recovery the
  // SADD would answer 1 and the same event would create a second duel.
  if (processedEventKeys.has(eventKey)) return 'already-claimed';
  if (!redis) return claimInMemory(eventKey);

  const pipeline = redis.pipeline();
  pipeline.sadd(PROCESSED_EVENTS_KEY, eventKey);
  pipeline.expire(PROCESSED_EVENTS_KEY, withJitter(PROCESSED_EVENTS_TTL_SECONDS));
  const results = await pipeline.exec();
  if (!results?.length) throw new Error('saga:dedup: pipeline returned no reply');
  const cmdErr = results.find(([err]) => err)?.[0];
  if (cmdErr) throw cmdErr;
  return results[0][1] === 1 ? 'claimed' : 'already-claimed';
}

/**
 * Claims in the process-local set used when Redis is not wired or is failing.
 *
 * Evicting the oldest half re-opens the dedup window for them. That is
 * acceptable here: this is a rolling window, not a ledger, and the chain is the
 * authority on what actually happened.
 */
function claimInMemory(eventKey: string): ClaimOutcome {
  if (processedEventKeys.has(eventKey)) return 'already-claimed';

  if (processedEventKeys.size > MAX_EVENT_KEYS) {
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.warn('saga:dedup:evicted', { size: processedEventKeys.size, cap: MAX_EVENT_KEYS });
    const entries = Array.from(processedEventKeys);
    entries.slice(0, entries.length / 2).forEach((k) => {
      processedEventKeys.delete(k);
    });
  }

  processedEventKeys.add(eventKey);
  return 'claimed';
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

export function errorMsg(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

// ── Saga dedup gate ────────────────────────────────────────────────────

export type DedupGateResult = { rejected: true } | { rejected: false };

/**
 * Idempotency gate for createDuelSaga: Redis-first with in-memory fallback.
 * Emits the dedup-rejected wide event and returns { rejected: true } when the
 * eventKey was already processed; takes the claim and returns { rejected: false }
 * otherwise. Redis errors degrade to the in-memory Set (fail-open for
 * availability, fail-closed for duplicate delivery within the process lifetime).
 */
export async function runDedupGate(
  eventKey: string | undefined,
  redis: Redis | undefined,
  emit: () => void,
): Promise<DedupGateResult> {
  if (!eventKey) return { rejected: false };

  let claim: ClaimOutcome;
  try {
    claim = await claimProcessed(eventKey, redis);
  } catch (redisErr) {
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.warn('saga:dedup:redis_error', {
      eventKey,
      error: errorMsg(redisErr),
    });
    // The process-local set checked above was empty, so this always wins the
    // claim: the fallback branch can only answer 'claimed' here.
    claim = await claimProcessed(eventKey);
  }

  if (claim === 'claimed') return { rejected: false };

  logger.info('saga:duel:dedup', { eventKey });
  // Reporting the rejection must never change the decision it reports: if this
  // were inside the Redis try, a logger failure would land in the catch and the
  // duplicate would be claimed against the in-memory set and processed.
  try {
    emit();
  } catch (emitErr) {
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.warn('saga:dedup:emit_failed', { eventKey, error: errorMsg(emitErr) });
  }
  return { rejected: true };
}

/** Wide event for a dedup-rejected duel creation (duplicate eventKey). */
export function emitDedupRejected(
  player: `0x${string}`,
  gameType: GameType,
  tierId: number,
  startMs: number,
): void {
  new WideEvent('saga:duel:create')
    .add('playerId', player)
    .add('gameType', gameType)
    .add('tierId', tierId)
    .add('outcome', 'rejected')
    .add('errorCode', 'DUPLICATE_EVENT_KEY')
    .add('latencyMs', Date.now() - startMs)
    .info();
}

/**
 * removeProcessed with a hard safety net: partial Redis mocks (or exotic
 * clients) can throw synchronously (e.g. missing srem) — the in-memory
 * delete must always run on the retry path.
 */
export async function removeProcessedSafe(eventKey: string, redis?: Redis): Promise<void> {
  try {
    await removeProcessed(eventKey, redis);
  } catch (removeErr) {
    // Stryker disable next-line BlockStatement: log-only catch — retry path must proceed
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.warn('saga:dedup:remove_failed', {
      eventKey,
      error: errorMsg(removeErr),
    });
  }
}
