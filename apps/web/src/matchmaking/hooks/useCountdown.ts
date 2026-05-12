/**
 * Countdown hook — starts counting down from `from` when `shouldStart` is true.
 *
 * Extracted from LiveMatchmaking to enable isolated testing of cleanup behavior.
 * The original inline setInterval had a timer leak: if the component unmounted
 * during the one-tick gap between setInterval() creation and ref assignment,
 * the interval would never be cleared (S12 bug).
 *
 * This hook returns a cleanup function via useEffect that always clears the
 * interval, preventing leaks regardless of unmount timing.
 *
 * Reset semantics use the "store information from previous renders" pattern
 * (https://react.dev/reference/react/useState#storing-information-from-previous-renders).
 * When `from` changes externally, the reset happens during render via
 * `setCount(from)`. This avoids a cascading setState inside useEffect
 * (react-doctor: no-cascading-set-state) which would render once at the old
 * value before the effect flushed.
 *
 * @param shouldStart Whether the countdown is active.
 * @param from Initial value, MUST be a finite integer `>= 1`. Invalid values
 *   are guarded at runtime (logs to console.error) but the hook still runs
 *   with the bad input. Specifically: `from = 0` fires `onComplete` after 1s
 *   (predicate `-1 <= 0` is true); `from < 0` fires after 1s; `from = NaN`
 *   loops forever silently (NaN arithmetic never satisfies `<= 0`). The
 *   guard exists so production logs surface upstream bugs.
 * @param onComplete Fires exactly once when the count hits zero. Latest
 *   reference is read at fire time via an internal ref — callers can pass
 *   a different callback between mount and completion without restarting.
 * @returns Current countdown value.
 */

import { useEffect, useRef, useState } from 'react';

export function useCountdown(shouldStart: boolean, from: number, onComplete: () => void): number {
  // Invariant: from must be a finite integer >= 1. Caller is responsible
  // for upstream guards (matchmaking validates the static MATCH_FOUND_COUNTDOWN_FROM
  // constant at module scope). Runtime check is defensive — silent NaN
  // would loop forever because `NaN - 1 === NaN` and `NaN <= 0 === false`.
  if (!Number.isFinite(from) || from < 1) {
    console.error('[useCountdown] invalid `from`', { from });
  }

  const [count, setCount] = useState(from);
  const [prevFrom, setPrevFrom] = useState(from);
  const [prevShouldStart, setPrevShouldStart] = useState(shouldStart);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Reset during render — no cascading setState in effect.
  // Two reset triggers:
  //   (a) `from` changed externally — countdown follows the new target.
  //   (b) `shouldStart` rising edge (false → true) — re-activation must
  //       start at `from` again, otherwise a previously-decremented count
  //       would linger until the first tick (visible 1s glitch).
  // `Object.is` over `!==` so NaN inputs don't trigger an infinite reset
  // loop (NaN !== NaN is always true; Object.is(NaN, NaN) is true).
  if (!Object.is(from, prevFrom)) {
    setPrevFrom(from);
    setCount(from);
  }
  if (shouldStart !== prevShouldStart) {
    setPrevShouldStart(shouldStart);
    if (shouldStart) {
      setCount(from);
    }
  }

  useEffect(() => {
    if (!shouldStart) return;

    let current = from;

    const interval = setInterval(() => {
      current -= 1;
      if (current <= 0) {
        clearInterval(interval);
        onCompleteRef.current();
        return;
      }
      setCount(current);
    }, 1000);

    return () => {
      clearInterval(interval);
    };
  }, [shouldStart, from]);

  return count;
}
