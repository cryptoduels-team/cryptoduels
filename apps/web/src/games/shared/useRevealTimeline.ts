import { useEffect, useRef } from 'react';
import { usePrefersReducedMotion } from '@/shared/motion/reduced-motion';

/**
 * The reveal timeline every instant game shares.
 *
 * Higher/Lower and Rock-Paper-Scissors were running the same five timeouts with
 * the same delays, and a third game would have copied them again. The phases and
 * the offsets are the product decision; the scheduling is not.
 *
 * Delays are cumulative from mount: 2.0 s suspense → 1.5 s reveal player →
 * 1.5 s reveal opponent → 0.5 s comparison → 0.8 s feedback, then onComplete.
 *
 * Under "reduced motion" the sequence is skipped to the outcome instead of
 * suppressed: the player still learns whether they won, without travelling.
 */
/** Feedback hold before the parent is told the animation finished. */
export const REDUCED_FEEDBACK_MS = 500;

export const REVEAL_STEPS = [
  { phase: 'reveal-player', delayMs: 2_000 },
  { phase: 'reveal-opponent', delayMs: 1_500 },
  { phase: 'comparison', delayMs: 1_500 },
  { phase: 'feedback', delayMs: 500 },
  { phase: 'complete', delayMs: 800 },
] as const;

/** Phase the reveal finishes on. */
export type RevealStep = (typeof REVEAL_STEPS)[number]['phase'];

/**
 * Drives a reveal timeline.
 *
 * @param setPhase called with each phase in order; unused when motion is reduced
 * @param onComplete called once at the end of the timeline
 */
export function useRevealTimeline(
  setPhase: (phase: Exclude<RevealStep, 'complete'>) => void,
  onComplete: () => void,
): void {
  const reduceMotion = usePrefersReducedMotion();

  // The parent recreates these callbacks on every render (React Compiler), so the
  // effect reads them through refs. Depending on their identity would tear down and
  // restart the whole timeline on an unrelated re-render.
  const setPhaseRef = useRef(setPhase);
  const onCompleteRef = useRef(onComplete);
  // eslint-disable-next-line react-hooks/refs -- latest-prop ref mirror, read only inside timers
  setPhaseRef.current = setPhase;
  // eslint-disable-next-line react-hooks/refs -- same mirror
  onCompleteRef.current = onComplete;

  useEffect(() => {
    if (reduceMotion) {
      setPhaseRef.current('feedback');
      const timer = setTimeout(() => onCompleteRef.current(), REDUCED_FEEDBACK_MS);
      return () => clearTimeout(timer);
    }

    const timers: ReturnType<typeof setTimeout>[] = [];
    let elapsed = 0;

    for (const step of REVEAL_STEPS) {
      elapsed += step.delayMs;
      const fire =
        step.phase === 'complete'
          ? () => onCompleteRef.current()
          : () => setPhaseRef.current(step.phase as Exclude<RevealStep, 'complete'>);
      timers.push(setTimeout(fire, elapsed));
    }

    return () => timers.forEach(clearTimeout);
  }, [reduceMotion]);
}
