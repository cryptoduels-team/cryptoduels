/**
 * mulberry32 — cross-engine determinism property tests (T30).
 *
 * PURPOSE: Guard the invariants that make mulberry32 safe to use as a shared
 * seed-driven PRNG for server-authoritative Pong. The server computes
 * keccak256({seed, inputs}) on-chain; if the output range or output for a
 * given seed ever changes, the on-chain replay hash breaks.
 *
 * Three property suites:
 *   PROP-Range     — every output ∈ [0, 1) for 1 000 distinct seeds
 *   PROP-Golden    — mulberry32(1337) first 5 values match reference vectors
 *                    computed once from the production implementation
 *   PROP-Overflow  — mulberry32(0xFFFFFFFF) first 10 values are finite, ∈ [0, 1)
 *
 * PROP-Golden is the cross-engine pinning contract. If V8's Math.imul or
 * Math.fround semantics ever diverge, this test catches it before the
 * on-chain hash silently mismatches.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mulberry32 } from './rng.js';

// ---------------------------------------------------------------------------
// PROP-Range: every output for any seed is strictly in [0, 1).
// ---------------------------------------------------------------------------
describe('PROP-Range — every output ∈ [0, 1) for 1000 distinct seeds', () => {
  it('fast-check 1000 seeds: all outputs are >= 0 and < 1, finite, not NaN', () => {
    fc.assert(
      fc.property(
        // Cover the full uint32 domain: unsigned integers 0..0xFFFFFFFF
        fc.integer({ min: 0, max: 0xffffffff }),
        (seed) => {
          const rng = mulberry32(seed);
          // Draw 10 samples per seed to increase per-seed coverage without
          // blowing up numRuns cost. 1000 seeds × 10 draws = 10 000 data points.
          for (let i = 0; i < 10; i++) {
            const v = rng();
            if (Number.isNaN(v)) return false;
            if (!Number.isFinite(v)) return false;
            if (v < 0) return false;
            if (v >= 1) return false;
          }
          return true;
        },
      ),
      { numRuns: 1000 },
    );
  });
});

// ---------------------------------------------------------------------------
// PROP-Golden: reference vectors for seed 1337.
//
// Values computed by running the PRODUCTION mulberry32 implementation and
// capturing the exact float64 output. They are NOT mocked or invented —
// they are the definition of "what the server and client must agree on".
//
// Algorithm:
//   state  = (seed + 0x6d2b79f5) >>> 0
//   t      = Math.imul(state ^ (state >>> 15), state | 1)
//   t     ^= t + Math.imul(t ^ (t >>> 7), t | 61)
//   output = ((t ^ (t >>> 14)) >>> 0) / 0x100000000
// ---------------------------------------------------------------------------
describe('PROP-Golden — mulberry32(1337) reference vectors', () => {
  /**
   * Reference vectors captured from the production implementation.
   * These are the canonical values for cross-engine agreement tests.
   * If any of these change, the on-chain replay hash is BROKEN.
   */
  const GOLDEN_SEED_1337 = [
    0.1844118325971067,   // call 1
    0.18998925131745636,  // call 2
    0.8104719922412187,   // call 3
    0.6437488221563399,   // call 4
    0.430774615611881,    // call 5
  ] as const;

  it('first 5 outputs match documented golden values (exact float64)', () => {
    const rng = mulberry32(1337);
    for (let i = 0; i < GOLDEN_SEED_1337.length; i++) {
      // toBe uses Object.is — exact float64 equality, not tolerance.
      // This is INTENTIONAL: float tolerance would defeat the cross-engine
      // contract. If the platform produces a different float64 for the same
      // bitwise operation, we WANT the test to fail.
      expect(rng()).toBe(GOLDEN_SEED_1337[i]);
    }
  });

  it('calling mulberry32(1337) twice produces identical sequences', () => {
    // Regression guard: validates that the closure carries independent state
    // and the golden values are reproducible (not a side-effect of prior run).
    const a = mulberry32(1337);
    const b = mulberry32(1337);
    for (const expected of GOLDEN_SEED_1337) {
      expect(a()).toBe(expected);
      expect(b()).toBe(expected);
    }
  });
});

// ---------------------------------------------------------------------------
// PROP-Overflow: seed 0xFFFFFFFF exercises maximum uint32 state.
// 32-bit overflow MUST be handled by `>>> 0` — BigInt would break Math.imul
// semantics and produce wrong values. This test is the regression guard.
// ---------------------------------------------------------------------------
describe('PROP-Overflow — mulberry32(0xFFFFFFFF) produces no degenerate output', () => {
  it('first 10 outputs are finite, non-NaN, >= 0, and < 1', () => {
    const rng = mulberry32(0xffffffff);
    for (let i = 0; i < 10; i++) {
      const v = rng();
      // Assert every invariant separately for clear failure messages.
      expect(Number.isNaN(v), `output[${i}] must not be NaN`).toBe(false);
      expect(Number.isFinite(v), `output[${i}] must be finite`).toBe(true);
      expect(v, `output[${i}] must be >= 0`).toBeGreaterThanOrEqual(0);
      expect(v, `output[${i}] must be < 1`).toBeLessThan(1);
    }
  });
});
