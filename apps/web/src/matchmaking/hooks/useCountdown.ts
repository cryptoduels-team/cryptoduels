/**
 * Countdown hook — starts at `from` and ticks down once per second while
 * `shouldStart` is true. Fires `onComplete` once when the count reaches zero.
 *
 * Reset happens during render via the "store information from previous renders"
 * pattern (https://react.dev/reference/react/useState#storing-information-from-previous-renders)
 * on either: (a) `from` change, or (b) `shouldStart` rising edge. This avoids
 * cascading setState inside useEffect and keeps the activation glitch-free.
 *
 * @param shouldStart Whether the countdown is active.
 * @param from Initial value, MUST be a finite integer `>= 1`. Invalid inputs
 *   are logged via `console.error` but the hook keeps running. Behavior with
 *   invalid `from`: `0` or negative → `onComplete` fires after 1s; `NaN` →
 *   silent infinite loop. The guard surfaces upstream bugs in production logs.
 * @param onComplete Latest reference is read at fire time via internal ref —
 *   callers may swap the callback between mount and completion.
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
  // react-doctor-disable-next-line react-hooks-js/refs -- latest-prop ref mirror; value read only in the post-commit interval callback, not render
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
