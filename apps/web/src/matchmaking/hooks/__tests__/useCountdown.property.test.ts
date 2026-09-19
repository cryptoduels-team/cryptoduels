/**
 * Property-based invariants for `useCountdown` — §6 of `docs/constitutions/MATCHMAKING-WS-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 3 it() blocks.
 *
 * Adds quantitative guarantees on top of the 5 example tests in
 * `useCountdown.test.ts` (S12 — timer leak prevention). The example tests
 * cover specific scenarios (unmount mid-countdown, rapid mount/unmount, late
 * shouldStart=true). Property tests certify the THREE class invariants:
 *
 *   1. INV-CountdownMonotonicDecrement — value strictly decreases each tick.
 *   2. INV-CountdownOnCompleteExactlyOnce — `onComplete` fires once per run.
 *   3. INV-CountdownResetOnPropChange — changing `from` resets the counter.
 *
 * @security This is UI-only state — no funds touched. Properties guard
 *   against UX regressions (countdown jumps, double-fire of `onComplete`,
 *   stale value after rejoin) that would degrade trust in the matchmaking
 *   experience.
 */

import { act, renderHook } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCountdown } from '../useCountdown';

const arbFrom = fc.integer({ min: 1, max: 10 });

describe('useCountdown · property-based invariants', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ─── INV-CountdownMonotonicDecrement ──────────────────────────────────
  //
  // After each 1000ms advance, the value strictly decreases by 1 until it
  // hits 0 (at which point onComplete fires and the value stays at the
  // last positive value — the hook does not transition to 0, see S12.2
  // example test). The example tests cover specific paths (3 → 2 → 1);
  // the property certifies the invariant for any starting value.

  it('INV-CountdownMonotonicDecrement — value decreases by 1 every 1000ms tick', () => {
    fc.assert(
      fc.property(arbFrom, (from) => {
        const onComplete = vi.fn();
        const { result, unmount } = renderHook(() => useCountdown(true, from, onComplete));

        try {
          expect(result.current).toBe(from);
          let last = from;
          // Tick `from - 1` times to walk down to 1 (avoid the boundary
          // tick which fires onComplete and exits the interval branch).
          for (let i = 0; i < from - 1; i++) {
            act(() => vi.advanceTimersByTime(1000));
            const current = result.current;
            expect(current).toBe(last - 1);
            expect(current).toBeLessThan(last);
            last = current;
          }
        } finally {
          unmount();
        }
      }),
      { numRuns: 20 },
    );
  });

  // ─── INV-CountdownOnCompleteExactlyOnce ───────────────────────────────
  //
  // After exactly `from * 1000` ms have elapsed, `onComplete` has fired
  // EXACTLY once. Advancing further (any amount) MUST NOT fire it again
  // — the interval clears itself when count hits 0. A regression that
  // forgot the `clearInterval` would fire onComplete every second
  // afterwards forever.

  it('INV-CountdownOnCompleteExactlyOnce — onComplete fires exactly once after from*1000ms', () => {
    fc.assert(
      fc.property(arbFrom, fc.integer({ min: 1, max: 5 }), (from, extraSeconds) => {
        const onComplete = vi.fn();
        const { unmount } = renderHook(() => useCountdown(true, from, onComplete));

        try {
          // Walk past completion.
          act(() => vi.advanceTimersByTime(from * 1000));
          expect(onComplete).toHaveBeenCalledTimes(1);

          // Walk further — must NOT fire again.
          act(() => vi.advanceTimersByTime(extraSeconds * 1000));
          expect(onComplete).toHaveBeenCalledTimes(1);
        } finally {
          unmount();
        }
      }),
      { numRuns: 15 },
    );
  });

  // ─── INV-CountdownResetOnPropChange ───────────────────────────────────
  //
  // When `from` changes, the displayed value MUST reset to the new `from`
  // immediately (next render). A regression that skipped the dep on
  // `from` would freeze the counter at its old value across rerenders —
  // fund-flow-adjacent in the play-again cycle, where the user expects
  // the countdown to restart on each new match.

  it('INV-CountdownResetOnPropChange — value resets to new from when prop changes', () => {
    fc.assert(
      fc.property(arbFrom, arbFrom, (from1, from2) => {
        fc.pre(from1 !== from2); // skip degenerate equal case (~10% precondition filter)
        const onComplete = vi.fn();
        const { result, rerender, unmount } = renderHook(
          ({ from }) => useCountdown(true, from, onComplete),
          { initialProps: { from: from1 } },
        );

        try {
          expect(result.current).toBe(from1);
          rerender({ from: from2 });
          // After rerender, the effect cleans up the previous interval
          // and starts a new one with the new `from`.
          expect(result.current).toBe(from2);
        } finally {
          unmount();
        }
      }),
      // Bumped 15 → 25 (P4.4 R1): the `fc.pre(from1 !== from2)` precondition
      // filters ~10% of attempts; 25 raw runs ≈ 22-23 effective runs.
      { numRuns: 25 },
    );
  });
});
