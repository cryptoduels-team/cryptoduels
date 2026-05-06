/**
 * Property-based invariants for withRetry — §1 of `docs/INFRA-CONSTITUTION.md`.
 * fast-check 4.7. 1 INV-X / 1 it() block.
 *
 * Nota: los aspectos no-deterministas de withRetry (jitter aleatorio, AbortSignal
 * vs sleep activo) están cubiertos por example tests en `retry.test.ts`. La
 * invariante profunda que aporta property es la cota de attempts.
 */

import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withRetry } from './retry.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

// ─── Helpers ──────────────────────────────────────────────────────────────

/**
 * Worst-case ms per retry attempt under fake timers: maxDelayMs (1s) + safety
 * margin for jitter variability and async-task ticks. Tighter than this risks
 * timer-race silent failures (mode 5 in cross-grade-up audit).
 */
const TIMER_BUDGET_PER_RETRY_MS = 1_500;
/** Extra retries-worth of headroom for the initial call + final reject flush. */
const ASYNC_TICK_HEADROOM = 2;

describe('withRetry · property-based invariants', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ─── INV-RetryBoundedAttempts ──────────────────────────────────────────
  //
  // Para maxRetries = K (random ∈ [1, 10]) y fn que SIEMPRE rechaza, fn se invoca
  // exactamente K+1 veces (1 inicial + K reintentos) antes de propagar el último error.
  //
  // Why it matters: sin esta cota, un fault transitorio infinito tumba el worker
  // (memory leak + log spam). Con cota fuera-de-uno, el SLO de duel resolution
  // se rompe en silencio (más latencia de lo esperado o reintentos perdidos).
  //
  // Strict equality (=== K+1) catches BOTH off-by-one regressions in the loop
  // boundary AND a regression where shouldRetry's default (always true) is broken.

  it('INV-RetryBoundedAttempts — fn invocada exactamente maxRetries+1 en always-fail', async () => {
    await fc.assert(
      fc.asyncProperty(
        // maxRetries ∈ [1, 10] — rango realista del proyecto.
        fc.integer({ min: 1, max: 10 }),
        async (maxRetries) => {
          const fn = vi.fn().mockRejectedValue(new Error('always-fail'));

          const promise = withRetry(fn, {
            maxRetries,
            // baseDelay corto para reducir tiempo de fast-check; jitter sigue activo.
            baseDelayMs: 10,
            // maxDelayMs cota máxima del jitter — relevante para la cota de tiempo.
            maxDelayMs: 1_000,
            action: 'prop',
          });

          // Attach rejection handler BEFORE advancing timers so unhandled rejections
          // don't pollute the test runner (pattern from existing retry.test.ts).
          const assertion = expect(promise).rejects.toThrow('always-fail');

          // Advance enough for all jittered delays (worst case: maxDelayMs * maxRetries).
          // Constants (TIMER_BUDGET_PER_RETRY_MS, ASYNC_TICK_HEADROOM) lift the
          // rationale into named values; see helpers section above.
          await vi.advanceTimersByTimeAsync(
            (maxRetries + ASYNC_TICK_HEADROOM) * TIMER_BUDGET_PER_RETRY_MS,
          );

          await assertion;

          // Sanity: fn was invoked at least once (rules out vacuous pass where withRetry
          // short-circuits without calling fn at all).
          expect(fn.mock.calls.length).toBeGreaterThan(0);

          // Invariant: exactly maxRetries+1 calls (1 initial attempt + K retries).
          expect(fn).toHaveBeenCalledTimes(maxRetries + 1);
        },
      ),
      { numRuns: 20 },
    );
  });
});
