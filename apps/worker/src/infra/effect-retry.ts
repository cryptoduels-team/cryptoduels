/**
 * Effect-based retry utility — replaces hand-rolled withRetry for saga consumers.
 *
 * Uses Effect retry with Schedule for exponential backoff.
 * Uses isRetryableError from error-classification.ts as the sole classification point (G4-3).
 *
 * Design: plain functions + Effect.Schedule (no Layer/Service — ADR 0009).
 * Consumers receive RetryExhaustedError on exhaustion with attempt metadata.
 * Non-retryable errors pass through unchanged (no wrapping).
 *
 * @module effect-retry
 */
import { Data, Duration, Effect, Fiber, Schedule } from 'effect';
import { logger } from '../logger.js';
import { isRetryableError } from './error-classification.js';

// ── Typed errors ──────────────────────────────────────────────────────

export class RetryExhaustedError extends Data.TaggedError('RetryExhaustedError')<{
  readonly attempts: number;
  readonly lastError: unknown;
  // Message is required: consumers log err.message on failure (e.g. the saga's
  // onReceiptSuccess catch); without it the exhaustion path logs an empty error.
  readonly message: string;
}> {}

// ── Options ───────────────────────────────────────────────────────────

export interface EffectRetryOptions {
  readonly maxRetries?: number;
  readonly baseDelayMs?: number;
  readonly maxDelayMs?: number;
  readonly shouldRetry?: (error: unknown, attempt?: number) => boolean;
}

const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_BASE_DELAY_MS = 200;
const DEFAULT_MAX_DELAY_MS = 10_000;

// ── Public API ────────────────────────────────────────────────────────

/**
 * Execute an Effect with retry on transient failures.
 *
 * Retries only errors where isRetryableError returns true (G4-3).
 * Non-retryable errors (reverts, nonce, auth) fail immediately without wrapping.
 * Exhaustion produces RetryExhaustedError with attempt metadata.
 * Eagerly starts via Effect.runFork (fake-timer compatible).
 *
 * @example
 * const result = await Effect.runPromise(
 *   withEffectRetry(
 *     Effect.tryPromise({ try: () => rpcCall(), catch: identity }),
 *     { maxRetries: 3, baseDelayMs: 200 }
 *   )
 * );
 */
export function withEffectRetry<A>(
  effect: Effect.Effect<A, unknown>,
  options: EffectRetryOptions = {},
): Effect.Effect<A, unknown> {
  const {
    maxRetries = DEFAULT_MAX_RETRIES,
    baseDelayMs = DEFAULT_BASE_DELAY_MS,
    maxDelayMs = DEFAULT_MAX_DELAY_MS,
    shouldRetry = isRetryableError,
  } = options;

  const schedule = Schedule.exponential(Duration.millis(baseDelayMs)).pipe(
    Schedule.upTo({ times: maxRetries }),
    Schedule.modifyDelay(({ duration }) =>
      Effect.succeed(
        Duration.min(
          Duration.millis(Math.round(Duration.toMillis(duration) * (0.5 + Math.random() * 0.5))),
          Duration.millis(maxDelayMs),
        ),
      ),
    ),
  );

  const retryEffect: Effect.Effect<A, unknown> = effect.pipe(
    // Per-attempt observability: the hand-rolled withRetry warned on every
    // retry; silent retries on the receipt path would hide degradation.
    Effect.tapError((error) =>
      // Stryker disable next-line BlockStatement,CallExpression: log-only — removal alters no behavior
      Effect.sync(() => {
        // Stryker disable next-line CallExpression,ConditionalExpression: log-only — removal alters no behavior
        logger.warn('effect_retry:attempt_failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      }),
    ),
    Effect.retry({ while: shouldRetry, schedule }),
    Effect.catchIf(
      (error: unknown) => shouldRetry(error),
      (lastError) =>
        Effect.fail(
          new RetryExhaustedError({
            attempts: maxRetries + 1,
            lastError,
            message: `retry exhausted after ${maxRetries + 1} attempts: ${
              lastError instanceof Error ? lastError.message : String(lastError)
            }`,
          }) as never,
        ),
    ),
  );

  // Fork+join (not direct Effect.return): tests use vi.useFakeTimers() and call
  // vi.advanceTimersByTimeAsync() BEFORE Effect.runPromise(). If we returned
  // retryEffect directly, no setTimeout would be scheduled yet when timers
  // advance, so retries would never fire. Eager fork ensures the Effect's
  // internal Schedule timers are registered before the test advances fake time.
  const fiber = Effect.runFork(retryEffect as never);
  return Fiber.join(fiber) as Effect.Effect<A, unknown>;
}
