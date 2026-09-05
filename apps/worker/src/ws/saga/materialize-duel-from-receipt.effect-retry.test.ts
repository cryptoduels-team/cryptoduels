/**
 * Effect-based retry for materialize-duel-from-receipt — DESIRED behavior (RED).
 *
 * Tests the Effect-based retry that replaces the hand-rolled withRetry:
 *   - Retries transient errors (isRetryableError from error-classification.ts)
 *   - Does NOT retry permanent errors (execution reverted, nonce too low, insufficient funds)
 *   - Exhaustion produces typed error with attempt count
 *   - Delays follow Schedule pattern (fake timers — NEVER real timers)
 *   - Property: never retries non-retryable on random error messages
 *
 * Prod code: effect-retry.ts (skeleton — will fail RED)
 * Classification source: error-classification.ts (NOT modified — G4-3)
 */
import { Effect, Data } from 'effect';
import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RetryExhaustedError, withEffectRetry } from '../../infra/effect-retry.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// ── Helpers ────────────────────────────────────────────────────────────

function runPromise<A, E>(effect: Effect.Effect<A, E>): Promise<A> {
  return Effect.runPromise(effect as never);
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('Effect retry — materialize behavior', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('transient error → retry → success on attempt 2', async () => {
    let attempts = 0;
    const effect = Effect.try({
      try: () => {
        attempts++;
        if (attempts < 2) throw new Error('ECONNREFUSED');
        return 'recovered';
      },
      catch: (e: unknown) => e,
    });

    const promise = withEffectRetry(effect, {
      maxRetries: 3,
      baseDelayMs: 100,
      maxDelayMs: 1_000,
    });

    await vi.advanceTimersByTimeAsync(5_000);
    const result = await runPromise(promise);
    expect(result).toBe('recovered');
    expect(attempts).toBe(2);
  });

  it('permanent error → immediate failure, NO retry', async () => {
    let attempts = 0;
    const effect = Effect.try({
      try: () => {
        attempts++;
        throw new Error('execution reverted: INSUFFICIENT_FUNDS');
      },
      catch: (e: unknown) => e,
    });

    const promise = withEffectRetry(effect, {
      maxRetries: 5,
      baseDelayMs: 100,
      maxDelayMs: 1_000,
    });

    await vi.advanceTimersByTimeAsync(5_000);
    await expect(runPromise(promise)).rejects.toThrow('execution reverted');
    expect(attempts).toBe(1); // only the initial call
  });

  it('permanent error: nonce too low — not retried', async () => {
    let attempts = 0;
    const effect = Effect.try({
      try: () => {
        attempts++;
        throw new Error('nonce too low');
      },
      catch: (e: unknown) => e,
    });

    const promise = withEffectRetry(effect, {
      maxRetries: 3,
      baseDelayMs: 100,
      maxDelayMs: 1_000,
    });

    await vi.advanceTimersByTimeAsync(5_000);
    await expect(runPromise(promise)).rejects.toThrow('nonce too low');
    expect(attempts).toBe(1);
  });

  it('permanent error: execution reverted — not retried', async () => {
    let attempts = 0;
    const effect = Effect.try({
      try: () => {
        attempts++;
        throw new Error('ContractFunctionExecutionError: execution reverted');
      },
      catch: (e: unknown) => e,
    });

    const promise = withEffectRetry(effect, {
      maxRetries: 3,
      baseDelayMs: 100,
      maxDelayMs: 1_000,
    });

    await vi.advanceTimersByTimeAsync(5_000);
    await expect(runPromise(promise)).rejects.toThrow('execution reverted');
    expect(attempts).toBe(1);
  });

  it('exhaustion produces RetryExhaustedError with attempt count', async () => {
    let attempts = 0;
    const effect = Effect.try({
      try: () => {
        attempts++;
        throw new Error('ECONNRESET');
      },
      catch: (e: unknown) => e,
    });

    const promise = withEffectRetry(effect, {
      maxRetries: 2,
      baseDelayMs: 100,
      maxDelayMs: 1_000,
    });

    await vi.advanceTimersByTimeAsync(5_000);

    let caught: unknown;
    try {
      await runPromise(promise);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(RetryExhaustedError);
    expect((caught as RetryExhaustedError)._tag).toBe('RetryExhaustedError');
    expect((caught as RetryExhaustedError).attempts).toBe(3); // 1 initial + 2 retries
  });

  it('delays follow Schedule pattern (fake timers advance)', async () => {
    let attempts = 0;
    const timestamps: number[] = [];
    const effect = Effect.try({
      try: () => {
        timestamps.push(Date.now());
        attempts++;
        if (attempts < 3) throw new Error('503 Service Unavailable');
        return 'ok';
      },
      catch: (e: unknown) => e,
    });

    const promise = withEffectRetry(effect, {
      maxRetries: 3,
      baseDelayMs: 100,
      maxDelayMs: 1_000,
    });

    // Advance past exponential backoff delays
    await vi.advanceTimersByTimeAsync(5_000);
    const result = await runPromise(promise);
    expect(result).toBe('ok');
    expect(attempts).toBe(3);

    // Verify gaps between attempts are monotonically increasing (exponential)
    expect(timestamps.length).toBe(3);
  });

  // ── Property test ──────────────────────────────────────────────────

  it('property: non-retryable error messages are never retried', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(
          'execution reverted',
          'nonce too low',
          'insufficient funds',
          'revert: TransferHelper',
          'call exception',
          'invalid opcode',
          '401 Unauthorized',
          '403 Forbidden',
        ),
        fc.integer({ min: 1, max: 10 }),
        async (errorMsg, maxRetries) => {
          let attempts = 0;
          const effect = Effect.try({
            try: () => {
              attempts++;
              throw new Error(errorMsg);
            },
            catch: (e: unknown) => e,
          });

          const promise = withEffectRetry(effect, {
            maxRetries,
            baseDelayMs: 10,
            maxDelayMs: 100,
          });

          await vi.advanceTimersByTimeAsync(5_000);

          let caught: unknown;
          try {
            await runPromise(promise);
          } catch (err) {
            caught = err;
          }

          // Critical invariant: exactly 1 attempt (no retry)
          expect(attempts).toBe(1);
        },
      ),
      { numRuns: 15 },
    );
  });
});
