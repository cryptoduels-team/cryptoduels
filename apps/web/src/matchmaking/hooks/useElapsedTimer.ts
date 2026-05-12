/**
 * Elapsed timer hook — counts milliseconds while `active` is true and resets
 * to zero on the falling edge (true → false) via the "store information from
 * previous renders" pattern
 * (https://react.dev/reference/react/useState#storing-information-from-previous-renders).
 *
 * Reset happens during render, not inside the effect — avoids a cascading
 * setState and the extra render it would force.
 *
 * @param active Whether the timer is running.
 * @returns Milliseconds elapsed since the most recent `active=true` transition.
 */

import { useEffect, useState } from 'react';

const TICK_INTERVAL_MS = 1000;

export function useElapsedTimer(active: boolean): number {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [prevActive, setPrevActive] = useState(active);

  // Reset on the falling edge only (true → false). The rising edge (false → true)
  // needs no work: `elapsedMs` is already 0 from initial mount or the previous
  // reset. Skipping `setPrevActive` on the rising edge avoids an extra render
  // — the change is committed in the next render cycle when the effect's tick
  // mutates `elapsedMs` anyway.
  if (prevActive && !active) {
    setPrevActive(false);
    setElapsedMs(0);
  } else if (!prevActive && active) {
    setPrevActive(true);
  }

  useEffect(() => {
    if (!active) return;

    const interval = setInterval(() => {
      setElapsedMs((ms) => ms + TICK_INTERVAL_MS);
    }, TICK_INTERVAL_MS);

    return () => {
      clearInterval(interval);
    };
  }, [active]);

  return elapsedMs;
}
