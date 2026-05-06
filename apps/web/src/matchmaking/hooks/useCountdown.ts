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
 * @param shouldStart Whether the countdown is active.
 * @param from Initial value, MUST be `>= 1`. Values `<= 0` are NOT supported —
 *   the interval would tick to negative values and `onComplete` would never
 *   fire (the termination predicate is `current <= 0`, hit immediately on
 *   `from = 0`). Caller is responsible for upstream guard. Sonnet-F4 (P4.4 R1).
 * @param onComplete Fires exactly once when the count hits zero.
 * @returns Current countdown value.
 */

import { useEffect, useRef, useState } from 'react';

export function useCountdown(shouldStart: boolean, from: number, onComplete: () => void): number {
  const [count, setCount] = useState(from);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (!shouldStart) return;

    let current = from;
    setCount(from);

    const interval = setInterval(() => {
      current -= 1;
      if (current <= 0) {
        clearInterval(interval);
        intervalRef.current = null;
        onCompleteRef.current();
        return;
      }
      setCount(current);
    }, 1000);
    intervalRef.current = interval;

    // Cleanup always clears the interval — prevents leak on unmount
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [shouldStart, from]);

  return count;
}
