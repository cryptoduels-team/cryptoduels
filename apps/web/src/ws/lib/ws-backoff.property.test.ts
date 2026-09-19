/**
 * Property-based invariants for WsBackoff — §3 of `docs/constitutions/MATCHMAKING-WS-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 3 it() blocks.
 *
 * Tests `backoffDelay(attempt, unitRng)` — pure function called by
 * `useWebSocket.ts` to schedule reconnect after a non-fatal close. Bounds
 * matter for two reasons:
 *
 *   1. Resilience: a runaway exponential would block reconnect indefinitely
 *      after a few quick failures. INV-WsBackoffMonotonicUpToCap caps it.
 *   2. Anti-thundering-herd: jitter MUST add randomness in `[0, base)`. A
 *      missing jitter would synchronize all clients hitting the server at
 *      the same instant after a restart.
 *
 * @security The cap (MAX_DELAY_MS) is the defense against an adversarial
 *   close-storm forcing absurd delays via huge attempt counts. Without it,
 *   `2 ** 100 * 1000` overflows to `Infinity` quickly.
 */

import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import {
  BASE_DELAY_MS,
  backoffDelay,
  defaultUnitRng,
  MAX_DELAY_MS,
  type UnitRng,
} from './ws-backoff';

// Arbitrary attempt count: realistic range that exercises both pre-cap and
// post-cap behaviour. attempt=1 is BASE*2; attempt=5 hits the cap (BASE*32 = 32s > 30s).
const arbAttempt = fc.integer({ min: 1, max: 100 });

// Unit RNG arbitrary: any float in `[0, 1)` modeled via fc.double restricted.
const arbUnit = fc.double({
  min: 0,
  max: 1,
  noNaN: true,
  noDefaultInfinity: true,
  // exclude the upper bound — defaultUnitRng cannot return 1 (Uint32 / 2^32 < 1)
  maxExcluded: true,
});

function rngOf(value: number): UnitRng {
  return () => value;
}

describe('WsBackoff · property-based invariants', () => {
  // ─── INV-WsBackoffBounds ──────────────────────────────────────────────
  //
  // For every attempt ≥ 1 and every unit RNG output in `[0, 1)`:
  //   exp + 0 ≤ delay ≤ exp + BASE_DELAY_MS
  // where exp = min(BASE * 2^attempt, MAX_DELAY_MS).
  //
  // The strict upper bound (`< exp + BASE_DELAY_MS`) holds in production
  // because `defaultUnitRng()` is exactly `Uint32 / 2^32 < 1`. The arbitrary
  // `fc.double({maxExcluded: true})` can emit a value u very close to 1 that
  // multiplies to BASE_DELAY_MS under floating-point rounding — so the
  // property test uses the inclusive bound and asserts the strict bound on
  // the production RNG path separately (covered by INV-Bounds + the
  // implementation note in `ws-backoff.ts`).
  //
  // Why it matters: callers schedule `setTimeout(..., delay)`. If `delay`
  // were ever NaN/Infinity/negative, the timer scheduler would either fire
  // immediately (DDoS risk) or never (reconnect dead-loop). Finite bounds
  // are the contract.

  it('INV-WsBackoffBounds — delay finite and in [exp, exp + BASE_DELAY_MS] for every attempt and rng', () => {
    fc.assert(
      fc.property(arbAttempt, arbUnit, (attempt, u) => {
        const delay = backoffDelay(attempt, rngOf(u));
        const exp = Math.min(BASE_DELAY_MS * 2 ** attempt, MAX_DELAY_MS);

        expect(Number.isFinite(delay)).toBe(true);
        expect(delay).toBeGreaterThanOrEqual(exp);
        expect(delay).toBeLessThanOrEqual(exp + BASE_DELAY_MS);
      }),
      { numRuns: 100 },
    );
  });

  // ─── INV-WsBackoffMonotonicUpToCap ────────────────────────────────────
  //
  // With jitter held constant (same RNG output), the exponential portion is
  // monotonically non-decreasing in `attempt` until it hits MAX_DELAY_MS,
  // then stays at the cap. This is what makes backoff a "back-off": each
  // attempt waits at LEAST as long as the previous one (modulo jitter),
  // which is essential for the server to recover.
  //
  // Why it matters: a regression that uses `2 * attempt` instead of
  // `2 ** attempt` would still pass INV-Bounds but fail this — the curve
  // would grow linearly, not exponentially, and the server would be hit
  // far too fast on attempt 5+.

  it('INV-WsBackoffMonotonicUpToCap — delay(n+1) ≥ delay(n) at fixed jitter (saturates at cap)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }), arbUnit, (attempt, u) => {
        const fixedRng = rngOf(u);
        const dN = backoffDelay(attempt, fixedRng);
        const dNext = backoffDelay(attempt + 1, fixedRng);
        expect(dNext).toBeGreaterThanOrEqual(dN);
      }),
      { numRuns: 100 },
    );
  });

  // ─── INV-WsBackoffJitterBounded ───────────────────────────────────────
  //
  // The jitter component is bounded by `BASE_DELAY_MS`: for the same
  // attempt, the spread between the smallest jitter (rng=0) and the
  // largest (rng→1) is strictly less than BASE_DELAY_MS.
  //
  // Why it matters: jitter exists to spread reconnect attempts over a
  // window. If jitter were unbounded (e.g. multiplied by exp), high
  // attempts would have huge variance and starve some clients of any
  // chance to reconnect quickly. The window is fixed at one base unit.

  it('INV-WsBackoffJitterBounded — spread for same attempt ≤ BASE_DELAY_MS', () => {
    fc.assert(
      fc.property(arbAttempt, arbUnit, arbUnit, (attempt, u1, u2) => {
        const d1 = backoffDelay(attempt, rngOf(u1));
        const d2 = backoffDelay(attempt, rngOf(u2));
        // Inclusive bound — see INV-WsBackoffBounds for the strict-bound
        // discussion; floating-point rounding of u very close to 1 can land
        // the spread on exactly BASE_DELAY_MS, but never above it.
        expect(Math.abs(d1 - d2)).toBeLessThanOrEqual(BASE_DELAY_MS);
      }),
      { numRuns: 100 },
    );
  });

  // ─── defaultUnitRng strict bound (Sonnet-F5, P4.4 R1) ─────────────────
  //
  // INV-WsBackoffBounds was relaxed from `<` to `≤` because the property
  // arbitrary `fc.double({maxExcluded: true})` can FP-round to exactly 1.
  // The PRODUCTION RNG (`Uint32 / 2^32`) is mathematically `< 1` even for
  // the maximal Uint32 (`0xFFFFFFFF / 0x100000000 = 0.9999999997...`).
  // A regression that swapped the divisor to `0xFFFFFFFF` (off-by-one)
  // would let the maximum Uint32 produce exactly `1.0` and break the
  // strict bound that production callers rely on.
  //
  // 1000 iterations is enough to hit the high tail of the Uint32 range
  // with non-trivial probability (the maximal value occurs roughly once
  // per 2^32 calls, but the curve to it is dense enough that 1000 calls
  // sample plenty of values close to the boundary).

  it('defaultUnitRng — production path is strictly < 1 across 1000 iterations', () => {
    for (let i = 0; i < 1000; i++) {
      const u = defaultUnitRng();
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1); // strict — must not equal 1
    }
  });

  // ─── defaultUnitRng deterministic strict-bound at Uint32 max ──────────
  //
  // Sonnet R2-4 caught that the 1000-iter empirical test has a near-zero
  // probability of hitting the maximal Uint32 (`0xFFFFFFFF`) — so a
  // regression that swapped the divisor `0x100000000 → 0xFFFFFFFF`
  // (off-by-one) would pass 99.977% of empirical runs. This deterministic
  // test injects `0xFFFFFFFF` directly via `crypto.getRandomValues` mock
  // and asserts the result stays `< 1`.
  //
  // If the divisor is `0x100000000` (correct): `0xFFFFFFFF / 0x100000000 ≈ 0.99999999...`.
  // If the divisor is `0xFFFFFFFF` (regression): `0xFFFFFFFF / 0xFFFFFFFF === 1.0`. FAIL.

  it('defaultUnitRng — strict < 1 even at Uint32 max (deterministic)', () => {
    const realGetRandom = crypto.getRandomValues.bind(crypto);
    try {
      // Force the maximal Uint32 — without this mock, hitting 0xFFFFFFFF
      // by chance is ~1/2^32 per call.
      vi.spyOn(crypto, 'getRandomValues').mockImplementation((arr) => {
        if (arr instanceof Uint32Array) {
          for (let i = 0; i < arr.length; i++) arr[i] = 0xff_ff_ff_ff;
        }
        return arr;
      });
      const u = defaultUnitRng();
      expect(u).toBeLessThan(1); // strict — regression in divisor would fail here
      expect(u).toBeGreaterThan(0.9999999); // and still close to 1
    } finally {
      vi.spyOn(crypto, 'getRandomValues').mockImplementation(realGetRandom);
    }
  });
});
