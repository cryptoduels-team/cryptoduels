/**
 * Property-based invariants for withEffectRetry — §4 of
 * `docs/constitutions/INFRA-CONSTITUTION.md`. fast-check 4.10. 1 INV-X / 1 it() block.
 *
 * Pattern: mirrors `materialize-duel-from-receipt.effect-retry.test.ts` —
 * uses Effect.try + catch to coerce thrown errors, retryable error messages,
 * vi.advanceTimersByTimeAsync for schedule timers.
 */

import { Effect } from 'effect';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type EffectRetryOptions, withEffectRetry } from './effect-retry.js';

describe('withEffectRetry · property-based invariants', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  // ─── INV-RetryBoundedAttempts ──────────────────────────────────────────
  //
  // Para maxRetries = K (random ∈ [1, 10], dominio completo de la tabla §1),
  // un Effect que siempre falla
  // (con error retryable) se ejecuta exactamente K+1 veces antes de
  // propagar RetryExhaustedError.
  //
  // Why it matters: sin esta cota, un fallo transitorio infinito tumba el
  // worker; con cota fuera-de-uno, el SLO se rompe en silencio.

  it('INV-RetryBoundedAttempts — K retries → exactamente K+1 invocaciones + RetryExhaustedError', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 10 }), async (K) => {
        let counter = 0;

        const effect = Effect.try({
          try: () => {
            counter++;
            throw new Error('request timeout');
          },
          catch: (e) => e,
        });

        const opts: EffectRetryOptions = {
          maxRetries: K,
          baseDelayMs: 10,
          maxDelayMs: 100,
        };

        const retryEffect = withEffectRetry(effect, opts);

        // Advance past all exponential backoff delays (worst case K=10:
        // ~10+20+40+80+100·6 ≈ 850ms con baseDelayMs 10, maxDelayMs 100).
        await vi.advanceTimersByTimeAsync(5_000);

        let caught = false;
        try {
          await Effect.runPromise(retryEffect);
        } catch (err) {
          expect((err as { name: string }).name).toBe('RetryExhaustedError');
          caught = true;
        }

        // INV: exactly K+1 invocations (1 initial + K retries).
        expect(counter).toBe(K + 1);

        // INV: never completed without RetryExhaustedError.
        expect(caught).toBe(true);
      }),
      { numRuns: 25 },
    );
  });
});
