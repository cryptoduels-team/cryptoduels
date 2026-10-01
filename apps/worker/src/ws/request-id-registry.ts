/**
 * Request-id idempotency registry backed by Redis SET NX PX + outcome storage.
 *
 * Atomic "first-writer-wins" claim per requestId within a configurable replay
 * window, with outcome capture and replay (Stripe-style idempotent requests).
 * Key shapes:
 *   - Claim:  `idem:req:{scope}:{requestId}`  (SET NX PX)
 *   - Outcome: `idem:out:{scope}:{requestId}` (SET PX — stored after handler completes)
 *
 * Failure mode — FAIL-OPEN:
 * If Redis returns an error (connection loss, timeout, etc.), the registry logs a
 * structured warning (wide-event style: single-line JSON with correlationId when
 * available) and returns `first`, allowing the command to proceed. Availability
 * is preferred over strict idempotency — a duplicate would be handled by the
 * existing correlationId dedup in dedup.ts or the domain handler's own guards.
 *
 * @see https://docs.stripe.com/api/idempotent_requests — "the first request's result
 *      is returned regardless of how many times the key is replayed"
 * @see idempotency-patterns SKILL.md §Redis-Backed Idempotency
 * @see redis-patterns SKILL.md §Atomic SET NX EX/PX
 */

import type { ServerMessage } from '@cryptoduels/shared/types/message';
import type { Redis } from 'ioredis';
import { logger } from '../logger.js';

// ---------------------------------------------------------------------------
// Key shapes
// ---------------------------------------------------------------------------

const IDEM_REQ_PREFIX = 'idem:req:'; // claim key
const IDEM_OUT_PREFIX = 'idem:out:'; // outcome key (set after handler completes)

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** Outcome captured from a successful handler execution. */
export interface Outcome {
  /** Timestamp of when the outcome was stored (used for replay ordering). */
  ts: number;
  /** All messages sent by the handler, in order. */
  messages: ServerMessage[];
}

/**
 * Result of claiming a requestId.
 *
 * - `first` — won the claim; execute the handler, capture outbound messages,
 *   then store the outcome with `storeOutcome`.
 * - `replay` — a stored outcome already exists; the caller MUST re-send the
 *   stored messages without executing the handler.
 * - `inFlight` — the claim exists but no outcome is stored yet (the original
 *   handler is still executing or failed before persisting). The caller must NOT
 *   execute — this avoids double-execution when a retry races with the original.
 *   This also covers the case where the handler throws: no outcome is stored,
 *   so a retry within the window will see `inFlight` and be rejected. This is
 *   intentional — a failed handler's retry may succeed only after the claim
 *   window expires (the client should retry with a fresh requestId if immediate
 *   recovery is needed).
 */
export type ClaimResult =
  | { kind: 'first' }
  | { kind: 'replay'; outcome: Outcome }
  | { kind: 'inFlight' };

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

const DEFAULT_WINDOW_MS = 300_000; // 5 min

/**
 * Attempt to claim execution rights for a requestId, returning the appropriate
 * action based on whether an outcome already exists.
 *
 * Uses Redis pattern (Stripe-style idempotent requests —
 * https://docs.stripe.com/api/idempotent_requests):
 *   1. SET NX PX <claimKey> — atomic first-writer claim
 *   2. If claimed: execute handler → SET <outcomeKey> <json> PX <window>
 *   3. On replay: GET <outcomeKey> → re-send stored messages
 *
 * Failure mode — FAIL-OPEN: on Redis error, returns `first` and logs a warning.
 *
 * @param redis     - Redis client instance
 * @param requestId - The client-generated requestId (opaque string, 1-64 chars)
 * @param scope     - Per-player scope (e.g. "player:0xAlice")
 * @param windowMs  - Replay window in milliseconds (default 300000)
 * @returns ClaimResult indicating whether to execute, replay, or reject.
 */
export async function claimForReplay(
  redis: Redis,
  requestId: string,
  scope: string,
  windowMs: number = DEFAULT_WINDOW_MS,
): Promise<ClaimResult> {
  const reqKey = `${IDEM_REQ_PREFIX}${scope}:${requestId}`;
  const outKey = `${IDEM_OUT_PREFIX}${scope}:${requestId}`;

  try {
    // Attempt claim (NX — only succeed if key doesn't exist)
    const claimed = await redis.set(reqKey, '1', 'PX', windowMs, 'NX');

    if (claimed === 'OK') {
      // Won the claim — check if an outcome already exists (race window)
      const raw = await redis.get(outKey);
      if (raw) {
        // Outcome exists — treat as if this was a late arrival; replay it
        try {
          const outcome: Outcome = JSON.parse(raw);
          return { kind: 'replay', outcome };
        } catch {
          // Corrupted outcome — treat as first (will overwrite)
          return { kind: 'first' };
        }
      }
      return { kind: 'first' };
    }

    // Key exists — claim lost. Check for stored outcome.
    const raw = await redis.get(outKey);
    if (raw) {
      try {
        const outcome: Outcome = JSON.parse(raw);
        return { kind: 'replay', outcome };
      } catch {
        // Corrupted outcome — fall through to inFlight
      }
    }
    return { kind: 'inFlight' };
  } catch (err) {
    // FAIL-OPEN: log structured warning and let the command proceed.
    logger.warn('idempotency:redis_error', {
      requestId,
      scope,
      error: (err as Error).message,
    });
    return { kind: 'first' };
  }
}

/**
 * Store the outcome of a handler execution.
 *
 * Called by the handler caller after the handler completes successfully.
 * Stores all sent messages as JSON under the outcome key, with the same
 * TTL as the claim window.
 *
 * Failure mode — FAIL-OPEN: on Redis error, log and proceed silently.
 * The claim key is still held — a retry will see `inFlight` and be rejected,
 * so the handler caller must re-execute the handler. This is acceptable
 * because the original execution succeeded.
 *
 * @param redis      - Redis client instance
 * @param requestId  - The client-generated requestId
 * @param scope      - Per-player scope
 * @param windowMs   - Replay window (must match the claim call)
 * @param messages   - Messages sent by the handler, in order
 */
export async function storeOutcome(
  redis: Redis,
  requestId: string,
  scope: string,
  windowMs: number,
  messages: ServerMessage[],
): Promise<void> {
  const outKey = `${IDEM_OUT_PREFIX}${scope}:${requestId}`;
  const outcome: Outcome = { ts: Date.now(), messages };
  try {
    await redis.set(outKey, JSON.stringify(outcome), 'PX', windowMs);
  } catch (err) {
    // FAIL-OPEN: outcome not stored. The claim persists, so a retry within
    // the window will see `inFlight` (not `first`) and be rejected. The
    // handler already completed successfully — the caller should retry and
    // succeed on outcome storage or let the window expire.
    logger.warn('idempotency:outcome_store_error', {
      requestId,
      scope,
      error: (err as Error).message,
    });
  }
}
