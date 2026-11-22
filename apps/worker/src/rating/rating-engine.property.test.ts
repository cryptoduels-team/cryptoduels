/**
 * Property tests — ELO rating engine (odd/tasks/elo-rating-engine.md T1).
 *
 * The window's whole point is that the rating moves in the right direction and
 * never explodes, so the invariants are:
 *  - conservation: one shared rounded Δ ⇒ ra2 + rb2 === ra + rb (until a clamp)
 *  - monotonicity: winning never lowers your rating, losing never raises it
 *  - bounds: [MIN_RATING, MAX_RATING]
 *
 * fast-check runs in the `worker` project here (its vitest project includes
 * every src test file that is not a wire, golden or standalone property file).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_RATING, MIN_RATING, updateRatings } from './rating-engine.js';

const RATING = fc.integer({ min: MIN_RATING, max: MAX_RATING });
const SCORES = [0, 0.5, 1] as const;

function clamped(ra: number, rb: number, score: number): boolean {
  const out = updateRatings(ra, rb, score);
  return (
    out.ra2 === MIN_RATING ||
    out.ra2 === MAX_RATING ||
    out.rb2 === MIN_RATING ||
    out.rb2 === MAX_RATING
  );
}

describe('updateRatings properties', () => {
  it('conservation: winner gain + loser loss = 0 whenever no bound trips', () => {
    fc.assert(
      fc.property(RATING, RATING, fc.constantFrom(...SCORES), (ra, rb, score) => {
        const { ra2, rb2 } = updateRatings(ra, rb, score);
        // Shared Δ is exact by construction; only a clamp can break the sum.
        if (!clamped(ra, rb, score)) {
          expect(ra2 + rb2).toBe(ra + rb);
        }
      }),
      { numRuns: 500 },
    );
  });

  it('monotonicity: a win (score 1) never lowers, a loss (score 0) never raises', () => {
    fc.assert(
      fc.property(RATING, RATING, (ra, rb) => {
        const win = updateRatings(ra, rb, 1);
        expect(win.ra2).toBeGreaterThanOrEqual(ra);
        expect(win.rb2).toBeLessThanOrEqual(rb);

        const loss = updateRatings(ra, rb, 0);
        expect(loss.ra2).toBeLessThanOrEqual(ra);
        expect(loss.rb2).toBeGreaterThanOrEqual(rb);
      }),
      { numRuns: 500 },
    );
  });

  it('bounds: results stay inside [MIN_RATING, MAX_RATING]', () => {
    fc.assert(
      fc.property(RATING, RATING, fc.constantFrom(...SCORES), (ra, rb, score) => {
        const { ra2, rb2 } = updateRatings(ra, rb, score);
        expect(ra2).toBeGreaterThanOrEqual(MIN_RATING);
        expect(ra2).toBeLessThanOrEqual(MAX_RATING);
        expect(rb2).toBeGreaterThanOrEqual(MIN_RATING);
        expect(rb2).toBeLessThanOrEqual(MAX_RATING);
      }),
      { numRuns: 500 },
    );
  });

  it('symmetry: mirroring the duel mirrors the outcome', () => {
    fc.assert(
      fc.property(RATING, RATING, fc.constantFrom(...SCORES), (ra, rb, score) => {
        const ab = updateRatings(ra, rb, score);
        const ba = updateRatings(rb, ra, 1 - score);
        expect(ba.ra2).toBe(ab.rb2);
        expect(ba.rb2).toBe(ab.ra2);
      }),
      { numRuns: 500 },
    );
  });

  it('the gap is respected: a bigger favorite never gains more, and the split stays zero-sum', () => {
    // The delta is SHARED (A +Δ, B −Δ): away from the bounds favGain equals
    // -underLoss exactly (zero-sum), and a wider gap never pays the favorite
    // more than an even match (Δ ≤ K/2). At extreme gaps Δ rounds to 0 for
    // both (the ratings genuinely stop moving), so ≥ 0, not > 0. Clamps are
    // where conservation breaks — same guard as the conservation test.
    fc.assert(
      fc.property(RATING, RATING, (ra, rb) => {
        const hi = Math.max(ra, rb);
        const lo = Math.min(ra, rb);
        const win = updateRatings(hi, lo, 1);
        if (clamped(hi, lo, 1)) return;
        const favGain = win.ra2 - hi;
        const underLoss = win.rb2 - lo; // negative or 0
        expect(favGain).toBeGreaterThanOrEqual(0);
        expect(favGain + underLoss).toBe(0); // shared delta — zero-sum (avoids -0)
        const even = updateRatings(hi, hi, 1);
        expect(favGain).toBeLessThanOrEqual(even.ra2 - hi); // ≤ K/2
      }),
      { numRuns: 300 },
    );
  });
});
