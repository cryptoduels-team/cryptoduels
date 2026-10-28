'use client';

import type { PongState } from '@cryptoduels/shared/games/pong/physics';
import { type RefObject, useEffect, useState } from 'react';

/** How often the screen-reader snapshot is republished. */
const A11Y_POLL_INTERVAL_MS = 1000;

export interface PongA11ySnapshot {
  p1: number;
  p2: number;
  secondsLeft: number;
  suddenDeath: boolean;
}

/**
 * Snapshot of the Pong score for screen readers, polled at 1 Hz from the
 * rAF-driven stateRef so the canvas-bearing component never re-renders per
 * frame. Canvas pixels are invisible to assistive tech otherwise
 * (WCAG 2.2 SC 1.3.1 + 4.1.3), so both the mock and the practice screen
 * publish the same aria-live region — this hook is that one implementation.
 */
export function usePongA11ySnapshot(
  stateRef: RefObject<PongState>,
  gameOverRef: RefObject<boolean>,
): PongA11ySnapshot {
  const [snapshot, setSnapshot] = useState<PongA11ySnapshot>({
    p1: 0,
    p2: 0,
    secondsLeft: 0,
    suddenDeath: false,
  });

  useEffect(() => {
    const interval = setInterval(() => {
      const s = stateRef.current;
      if (gameOverRef.current) return;
      const secondsLeft = Math.max(0, Math.ceil(s.timeRemainingMs / 1000));
      const suddenDeath = secondsLeft === 0 && s.score.p1 === s.score.p2;
      setSnapshot({ p1: s.score.p1, p2: s.score.p2, secondsLeft, suddenDeath });
    }, A11Y_POLL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [stateRef, gameOverRef]);

  return snapshot;
}
