/**
 * Property tests for the feature-flag core.
 *
 * The properties that matter for a rollout are: determinism (a subject never
 * flips between calls), monotonicity (a bigger share is a superset of a
 * smaller one) and a spread that actually approximates the requested percent.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bucketOf, isFlagEnabled } from './flags.js';

const subject = fc.string({ minLength: 1, maxLength: 64 });

describe('feature flags — properties', () => {
  it('bucketOf is a pure function of (flag, subject)', () => {
    fc.assert(
      fc.property(fc.string(), subject, (flagKey, id) => {
        expect(bucketOf(flagKey, id)).toBe(bucketOf(flagKey, id));
      }),
      { numRuns: 500 },
    );
  });

  it('0% never enables and 100% always enables', () => {
    fc.assert(
      fc.property(fc.string(), subject, (flagKey, id) => {
        expect(isFlagEnabled({ raw: '0%', flagKey, subjectId: id })).toBe(false);
        expect(isFlagEnabled({ raw: '100%', flagKey, subjectId: id })).toBe(true);
      }),
      { numRuns: 500 },
    );
  });

  it('rollout is monotonic in the requested percent', () => {
    fc.assert(
      fc.property(
        fc.string(),
        subject,
        fc.integer({ min: 0, max: 99 }),
        fc.integer({ min: 1, max: 100 }),
        (flagKey, id, a, b) => {
          const low = Math.min(a, b);
          const high = Math.max(a, b);
          fc.pre(high > low);
          if (isFlagEnabled({ raw: `${low}%`, flagKey, subjectId: id })) {
            expect(isFlagEnabled({ raw: `${high}%`, flagKey, subjectId: id })).toBe(true);
          }
        },
      ),
      { numRuns: 1000 },
    );
  });

  it('a large population approximates the requested share', () => {
    const flagKey = 'FLAG_DISTRIBUTION';
    const population = Array.from(
      { length: 20_000 },
      (_, i) => `0x${i.toString(16).padStart(40, '0')}`,
    );
    for (const percent of [1, 5, 25, 50, 75]) {
      const enabled = population.filter((id) =>
        isFlagEnabled({ raw: `${percent}%`, flagKey, subjectId: id }),
      ).length;
      const ratio = (enabled / population.length) * 100;
      // Allow 0.3 percentage points of absolute error over 20k samples.
      expect(Math.abs(ratio - percent)).toBeLessThanOrEqual(0.3);
    }
  });
});
