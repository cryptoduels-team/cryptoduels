'use client';

import { AnimatePresence, m } from 'motion/react';
import type { DieFace } from '@/games/dice/dice-faces';
import type { DicePhase } from '@/games/dice/useDicePhaseSequence';
import { spring } from '@/shared/lib/motion';
import { motionDurationS, motionEase } from '@/shared/lib/motion-tokens';

interface DiceStatusTextProps {
  phase: DicePhase;
  displayMy: DieFace;
  displayOpponent: DieFace;
}

/**
 * Animated status text for each phase of the dice duel.
 *
 * AnimatePresence cross-fades messages; the reveal and feedback phases share a
 * spring-based scale-in so the final result lands with the same playful timing
 * the original implementation used.
 *
 * Accessibility note: the host (`DiceAnimation`) wraps this component in a
 * container with `aria-live="assertive"` and a dynamic `aria-label`. We do NOT
 * declare a live region here — duplicating it would cause double announcements.
 * If you reuse `DiceStatusText` outside `DiceAnimation`, wrap it in your own
 * live region.
 */
export function DiceStatusText({ phase, displayMy, displayOpponent }: DiceStatusTextProps) {
  return (
    <div className="h-16 flex items-center justify-center">
      <AnimatePresence mode="wait">
        {phase === 'suspense' && (
          <m.p
            key="suspense"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: motionDurationS.enter, ease: motionEase.out }}
            className="text-sm text-text-muted"
          >
            Lanzando los dados…
          </m.p>
        )}

        {phase === 'rolling' && (
          <m.p
            key="rolling"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: motionDurationS.enter, ease: motionEase.out }}
            className="text-sm text-text-muted"
          >
            Resolviendo…
          </m.p>
        )}

        {phase === 'reveal' && (
          <m.div
            key="reveal"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={spring.playful}
            className="flex flex-col items-center gap-1"
          >
            <ResultScoreSpan
              displayMy={displayMy}
              displayOpponent={displayOpponent}
              withGlow={false}
            />
          </m.div>
        )}

        {phase === 'feedback' && (
          <m.div
            key="feedback"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: motionDurationS.reveal, ease: motionEase.reveal }}
            className="flex flex-col items-center gap-1"
          >
            <ResultScoreSpan displayMy={displayMy} displayOpponent={displayOpponent} withGlow />
            <m.span
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: motionDurationS.enter, ease: motionEase.out }}
              className="text-xs text-text-muted tracking-widest uppercase"
            >
              gana el duelo
            </m.span>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface ResultScoreSpanProps {
  displayMy: DieFace;
  displayOpponent: DieFace;
  withGlow: boolean;
}

/** Shared score readout for `reveal` and `feedback` phases — the only visual
 *  difference is the winner-glow textShadow, which `withGlow` toggles. */
function ResultScoreSpan({ displayMy, displayOpponent, withGlow }: ResultScoreSpanProps) {
  return (
    <span
      className="text-3xl font-bold tracking-wider"
      style={{
        fontFamily: 'var(--font-display)',
        color: 'var(--accent)',
        textShadow: withGlow ? '0 0 24px var(--dice-glow-win)' : undefined,
      }}
    >
      {displayMy} vs {displayOpponent}
    </span>
  );
}
