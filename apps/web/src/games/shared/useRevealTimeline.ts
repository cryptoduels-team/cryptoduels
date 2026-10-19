import { useMountEffect } from '@/shared/hooks/useMountEffect';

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
 * Game animations ALWAYS play — they are core gameplay, not decoration — so
 * "reduced motion" skips to the outcome instead of suppressing the result.
 */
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
  useMountEffect(() => {
    const reduceMotion =
      typeof document !== 'undefined' && document.documentElement.dataset.reduceMotion === 'true';

    if (reduceMotion) {
      setPhase('feedback');
      const timer = setTimeout(onComplete, 500);
      return () => clearTimeout(timer);
    }

    const timers: ReturnType<typeof setTimeout>[] = [];
    let elapsed = 0;

    for (const step of REVEAL_STEPS) {
      elapsed += step.delayMs;
      const fire = step.phase === 'complete' ? () => onComplete() : () => setPhase(step.phase);
      timers.push(setTimeout(fire, elapsed));
    }

    return () => timers.forEach(clearTimeout);
  });
}
