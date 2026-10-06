/**
 * Activity feed — producer (fail-open, fire-and-forget).
 *
 * Dispatch-and-forget: a hung/slow Redis must never delay duel resolution.
 * The caller captures participants before the command removes the duel and
 * passes the fully built record in.
 *
 * @security Money path — the feed is a social-proof dashboard sidecar.
 * A feed failure must never block or alter the duel resolution pipeline.
 */

import type { ResolvedDuelActivity } from '@cryptoduels/shared/types/activity';
import type { Redis } from 'ioredis';
import { recordResolvedDuelActivity } from '../infra/activity-feed.js';
import { logger } from '../logger.js';

/**
 * Convert a viem Log blockTimestamp (bigint of Unix seconds) to Unix ms.
 *
 * Falls back to the current time when the log carries no timestamp, so a
 * missing field can never persist `NaN` into an activity entry.
 */
export function blockTimestampToMs(blockTimestamp: bigint | number | null | undefined): number {
  if (blockTimestamp == null) return Date.now();
  // viem returns block timestamps as bigint seconds; normalize to ms exactly once.
  return Number(blockTimestamp) * 1000;
}

/**
 * Fire-and-forget dispatch of ONE resolved-duel activity record.
 *
 * `entry` is persisted verbatim (JSON.stringify), so it must never carry the
 * Redis client — the client is passed as a separate argument on purpose.
 * Failures are logged and swallowed: the duel pipeline is never affected.
 *
 * @param redis - Redis client used by the feed producer.
 * @param entry - Complete activity record (no client, no extra fields).
 */
export function dispatchResolvedActivity(redis: Redis, entry: ResolvedDuelActivity): void {
  recordResolvedDuelActivity(redis, entry).catch((err: unknown) => {
    logger.warn('activity-feed:dispatch_failed', {
      duelId: entry.duelId,
      error: err instanceof Error ? err.message : String(err),
    });
  });
}
