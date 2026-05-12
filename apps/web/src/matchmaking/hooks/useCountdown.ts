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
 * @param from Initial value, MUST be `>= 1`. Values `<= 0` are NOT supported —
 *   the interval would tick to negative values and `onComplete` would never
 *   fire (the termination predicate is `current <= 0`, hit immediately on
 *   `from = 0`). Caller is responsible for upstream guard. Sonnet-F4 (P4.4 R1).
 * @param onComplete Fires exactly once when the count hits zero. Latest
 *   reference is read at fire time via an internal ref — callers can pass
 *   a different callback between mount and completion without restarting.
 * @returns Current countdown value.
 */

import { useEffect, useRef, useState } from 'react';

export function useCountdown(shouldStart: boolean, from: number, onComplete: () => void): number {
  const [count, setCount] = useState(from);
  const [prevFrom, setPrevFrom] = useState(from);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Reset on `from` change during render — no cascading setState in effect.
  if (from !== prevFrom) {
    setPrevFrom(from);
    setCount(from);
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
