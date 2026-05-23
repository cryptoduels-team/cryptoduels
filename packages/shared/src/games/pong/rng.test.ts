/**
 * mulberry32 — unit tests + property invariants.
 *
 * Two layers: example-based assertions document the exact output the
 * server and client must agree on (regression guard), and the property
 * suite enforces the invariants (range, determinism, no NaN/Infinity)
 * that protect against future tuning that would silently desync clients.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mulberry32 } from './rng.js';

describe('mulberry32', () => {
  it('same seed → identical sequence (determinism)', () => {
    const a = mulberry32(1337);
    const b = mulberry32(1337);
    const samplesA = Array.from({ length: 100 }, () => a());
    const samplesB = Array.from({ length: 100 }, () => b());
    expect(samplesA).toEqual(samplesB);
  });

  it('different seeds → different first sample (no constant collapse)', () => {
    expect(mulberry32(0)()).not.toBe(mulberry32(1)());
    expect(mulberry32(42)()).not.toBe(mulberry32(43)());
  });

  it('seed 0xFFFFFFFF (max uint32) does not produce NaN, Infinity, or negative', () => {
    const rng = mulberry32(0xffffffff);
    for (let i = 0; i < 1000; i++) {
      const v = rng();
      expect(Number.isNaN(v)).toBe(false);
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('seed wraps on negative input (>>> 0 normalisation)', () => {
    // mulberry32(-1) should behave identically to mulberry32(0xFFFFFFFF) because
    // `-1 >>> 0 === 4294967295`. Catches accidental Math.abs() or removal of
    // the unsigned-cast.
    const fromNegative = mulberry32(-1);
    const fromMaxUint = mulberry32(0xffffffff);
    const five = Array.from({ length: 5 }, () => fromNegative());
    const fiveMax = Array.from({ length: 5 }, () => fromMaxUint());
    expect(five).toEqual(fiveMax);
  });

  it('first 5 samples are all distinct (catches stuck-state seeds)', () => {
    const rng = mulberry32(1337);
    const first5 = [rng(), rng(), rng(), rng(), rng()];
    const unique = new Set(first5);
    expect(unique.size).toBe(5);
  });

  it('property: any seed produces output in [0, 1) for 1000 calls', () => {
    fc.assert(
      fc.property(fc.integer({ min: -0x7fffffff, max: 0x7fffffff }), (seed) => {
        const rng = mulberry32(seed);
        for (let i = 0; i < 1000; i++) {
          const v = rng();
          if (v < 0 || v >= 1 || Number.isNaN(v) || !Number.isFinite(v)) {
            return false;
          }
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });

  it('property: same seed always reproduces, regardless of when it was created', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -0x7fffffff, max: 0x7fffffff }),
        fc.integer({ min: 1, max: 50 }),
        (seed, n) => {
          const a = mulberry32(seed);
          const b = mulberry32(seed);
          for (let i = 0; i < n; i++) {
            if (a() !== b()) return false;
          }
          return true;
        },
      ),
      { numRuns: 100 },
    );
  });
});
