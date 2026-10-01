/**
 * Request-id idempotency registry backed by Redis SET NX PX.
 *
 * Atomic "first-writer-wins" claim per requestId within a configurable replay
 * window. Key shape: `idem:req:{scope}:{requestId}` where scope is `player:{addr}`
 * to avoid cross-player false collisions.
 *
 * Failure mode — FAIL-OPEN:
 * If Redis returns an error (connection loss, timeout, etc.), the registry logs a
 * structured warning (wide-event style: single-line JSON with correlationId when
 * available) and returns `true`, allowing the command to proceed. Availability
 * is preferred over strict idempotency — a duplicate would be handled by the
 * existing correlationId dedup in dedup.ts or the domain handler's own guards.
 *
 * @see idempotency-patterns SKILL.md §Redis-Backed Idempotency
 * @see redis-patterns SKILL.md §Atomic SET NX EX/PX
 */

import type { Redis } from 'ioredis';
import { logger } from '../logger.js';

const IDEM_PREFIX = 'idem:req:';

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

const DEFAULT_WINDOW_MS = 300_000; // 5 min

/**
 * Attempt to claim execution rights for a requestId.
 *
 * Uses `SET key value NX PX <windowMs>` — atomic claim. If the key already
 * exists within its TTL, another caller already won and the caller must NOT
 * execute the command.
 *
 * @param redis         - Redis client instance
 * @param requestId     - The client-generated requestId (opaque string, 1-64 chars)
 * @param scope         - Per-player scope to prevent cross-player false collisions
 * @param windowMs      - Replay window in milliseconds (default 300000)
 * @returns true if this caller won first-execution rights, false if duplicate
 */
export async function claimRequestId(
  redis: Redis,
  requestId: string,
  scope: string,
  windowMs: number = DEFAULT_WINDOW_MS,
): Promise<boolean> {
  const key = `${IDEM_PREFIX}${scope}:${requestId}`;
  try {
    // SET NX PX is atomic — Redis docs: "SET key value NX PX milliseconds"
    // (SETNX and PEXPIRE separately are NOT atomic — race condition between them)
    const result = await redis.set(key, '1', 'PX', windowMs, 'NX');
    return result === 'OK'; // null = key exists = duplicate
  } catch (err) {
    // FAIL-OPEN: log structured warning (wide-event style single line)
    // and let the command proceed. Availability > strict idempotency.
    logger.warn('idempotency:redis_error', {
      requestId,
      scope,
      error: (err as Error).message,
    });
    return true;
  }
}
