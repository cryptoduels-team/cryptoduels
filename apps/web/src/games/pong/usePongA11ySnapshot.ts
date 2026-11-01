/**
 * Shared Pong screen-reader snapshot.
 *
 * The canvas is invisible to assistive tech, so both the duel screen and the
 * practice screen republish score, time left and the sudden-death flag into an
 * aria-live region (WCAG 2.2 SC 1.3.1 + 4.1.3).
 *
 * The poll is throttled to 1 Hz on purpose: the loop state updates at 60 Hz and
 * re-rendering the canvas-bearing component on every frame would drop the frame
 * budget, while a faster live region floods speech synthesis.
 */

import type { PongState } from '@cryptoduels/shared/games/pong/physics';
import { useEffect, useRef, useState } from 'react';
import { useMountEffect } from '@/shared/hooks/useMountEffect';

const A11Y_POLL_INTERVAL_MS = 1000;

export interface PongA11ySnapshot {
  p1: number;
  p2: number;
  secondsLeft: number;
  suddenDeath: boolean;
}

interface UsePongA11ySnapshotOptions {
  /** Loop state, owned by the caller and mutated 60 times a second. */
  stateRef: React.RefObject<PongState>;
  /** Set by the caller once the match ends; the poll stops republishing. */
  gameOverRef: React.RefObject<boolean>;
  /** Pending forfeit confirmation timer, cleared on unmount. */
  forfeitTimeoutRef: React.RefObject<ReturnType<typeof setTimeout> | null>;
}

export function usePongA11ySnapshot({
  stateRef,
  gameOverRef,
  forfeitTimeoutRef,
}: UsePongA11ySnapshotOptions): PongA11ySnapshot {
  const [snapshot, setSnapshot] = useState<PongA11ySnapshot>({
    p1: 0,
    p2: 0,
    secondsLeft: 0,
    suddenDeath: false,
  });

  // A pending "are you sure" must not fire after the player navigated away.
  useMountEffect(() => {
    return () => {
      if (forfeitTimeoutRef.current) clearTimeout(forfeitTimeoutRef.current);
    };
  });

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const interval = setInterval(() => {
      if (!mounted.current) return;
      const s = stateRef.current;
      if (!s || gameOverRef.current) return;
      const secondsLeft = Math.max(0, Math.ceil(s.timeRemainingMs / 1000));
      const suddenDeath = secondsLeft === 0 && s.score.p1 === s.score.p2;
      setSnapshot({ p1: s.score.p1, p2: s.score.p2, secondsLeft, suddenDeath });
    }, A11Y_POLL_INTERVAL_MS);
    return () => {
      mounted.current = false;
      clearInterval(interval);
    };
  }, [stateRef, gameOverRef]);

  return snapshot;
}
