/**
 * Elapsed timer hook — tracks milliseconds elapsed while `active` is true.
 *
 * Extracted from LiveMatchmaking to enable isolated testing of cleanup
 * behavior. The original inline `setInterval` had no explicit cleanup in
 * the effect that created it; cleanup lived in three other places
 * (`useMountEffect` unmount, `matchPhase=matched` effect, `ALREADY_IN_DUEL`
 * effect). That worked but violated Rules of React (each effect must
 * clean up what it creates) and was fragile against future changes.
 *
 * This hook returns a cleanup function via useEffect that always clears
 * the interval, preventing leaks regardless of unmount timing or future
 * refactors of the consuming component.
 *
 * Reset semantics use the "store information from previous renders"
 * pattern (https://react.dev/reference/react/useState#storing-information-from-previous-renders).
 * When `active` transitions true → false, the reset to 0 happens during
 * render via `setElapsedMs(0)`. This avoids a cascading setState inside
 * useEffect (react-doctor: no-cascading-set-state) which would force an
 * extra render to flush the reset.
 *
 * @param active Whether the timer is running. Transitions reset elapsed
 *   to zero — the matchmaking UI only reads elapsed while searching.
 * @returns Milliseconds elapsed since the most recent `active=true`
 *   transition.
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
