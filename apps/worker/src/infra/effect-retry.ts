/**
 * Effect-based retry utility — replaces hand-rolled withRetry for saga consumers.
 *
 * Uses Effect.retry with Schedule for exponential backoff.
 * Uses isRetryableError from error-classification.ts as the sole classification point (G4-3).
 *
 * Design: plain functions + Effect.Schedule (no Layer/Service — ADR 0009).
 * Consumers receive RetryExhaustedError on exhaustion with attempt metadata.
 *
 * @module effect-retry
 */
import { Data, Duration, Effect, Schedule } from 'effect';
import { isRetryableError } from './error-classification.js';

// ── Typed errors ──────────────────────────────────────────────────────

export class RetryExhaustedError extends Data.TaggedError('RetryExhaustedError')<{
  readonly attempts: number;
  readonly lastError: unknown;
}> {}

// ── Options ───────────────────────────────────────────────────────────

export interface EffectRetryOptions {
  readonly maxRetries?: number;
  readonly baseDelayMs?: number;
  readonly maxDelayMs?: number;
  readonly action?: string;
}

const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_BASE_DELAY_MS = 200;
const DEFAULT_MAX_DELAY_MS = 10_000;

// ── Schedule builder ──────────────────────────────────────────────────

function buildRetrySchedule(maxRetries: number, baseDelayMs: number): Schedule.Schedule<unknown> {
  return Schedule.exponential(Duration.millis(baseDelayMs)).pipe(
    Schedule.upTo({ times: maxRetries }),
  );
}

// ── Public API ────────────────────────────────────────────────────────

/**
 * Execute an Effect with retry on transient failures.
 *
 * Retries only errors where isRetryableError returns true (G4-3).
 * Non-retryable errors (reverts, nonce, auth) fail immediately.
 *
 * @example
 * const result = yield* withEffectRetry(
 *   Effect.tryPromise({ try: () => rpcCall(), catch: identity }),
 *   { maxRetries: 3, baseDelayMs: 200 }
 * );
 */
export function withEffectRetry<A>(
  effect: Effect.Effect<A, unknown>,
  options: EffectRetryOptions = {},
): Effect.Effect<A, unknown> {
  const {
    maxRetries = DEFAULT_MAX_RETRIES,
    baseDelayMs = DEFAULT_BASE_DELAY_MS,
  } = options;

  // GREEN: implement retry logic using Effect.retry with Schedule
  // GREEN: use isRetryableError as the while predicate
  // GREEN: on exhaustion, map to RetryExhaustedError with attempt count
  return effect;
}
