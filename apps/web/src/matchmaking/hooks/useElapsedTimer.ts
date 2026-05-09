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
 * @param active Whether the timer is running. Transitions reset elapsed
 *   to zero — the matchmaking UI only reads elapsed while searching.
 * @returns Milliseconds elapsed since the most recent `active=true`
 *   transition.
 */

import { useEffect, useState } from 'react';

const TICK_INTERVAL_MS = 1000;

export function useElapsedTimer(active: boolean): number {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (!active) {
      setElapsedMs(0);
      return;
    }

    const interval = setInterval(() => {
      setElapsedMs((ms) => ms + TICK_INTERVAL_MS);
    }, TICK_INTERVAL_MS);

    return () => {
      clearInterval(interval);
    };
  }, [active]);

  return elapsedMs;
}
