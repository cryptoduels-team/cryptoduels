'use client';

import { AnimatePresence, m } from 'framer-motion';
import type { DieFace } from '@/games/dice/dice-faces';
import type { DicePhase } from '@/games/dice/useDicePhaseSequence';
import { spring } from '@/shared/lib/motion';

interface DiceStatusTextProps {
  phase: DicePhase;
  displayMy: DieFace;
  displayOpponent: DieFace;
  tiedValue: DieFace;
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
export function DiceStatusText({
  phase,
  displayMy,
  displayOpponent,
  tiedValue,
}: DiceStatusTextProps) {
  return (
    <div className="h-16 flex items-center justify-center">
      <AnimatePresence mode="wait">
        {phase === 'suspense' && (
          <m.p
            key="suspense"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25 }}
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
            transition={{ duration: 0.2 }}
            className="text-sm text-text-muted"
          >
            Resolviendo…
          </m.p>
        )}

        {phase === 'tied-reveal' && (
          <m.div
            key="tied-reveal"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={spring.playful}
            className="flex flex-col items-center gap-1"
          >
            <span
              className="text-3xl font-bold tracking-wider"
              style={{
                fontFamily: 'var(--font-display)',
                color: 'var(--text-primary)',
              }}
            >
              {tiedValue} vs {tiedValue}
            </span>
          </m.div>
        )}

        {phase === 'tie-text' && (
          <m.p
            key="tie-text"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={spring.bouncy}
            className="text-sm font-bold"
            style={{ color: 'var(--warning)', fontFamily: 'var(--font-display)' }}
          >
            ¡Empate! Tirando de nuevo…
          </m.p>
        )}

        {phase === 'reroll-tumble' && (
          <m.p
            key="reroll-tumble"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="text-sm text-text-muted"
          >
            Desempate…
          </m.p>
        )}

        {(phase === 'reroll-reveal' || phase === 'reveal') && (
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
            transition={{ duration: 0.35, ease: 'easeOut' }}
            className="flex flex-col items-center gap-1"
          >
            <ResultScoreSpan displayMy={displayMy} displayOpponent={displayOpponent} withGlow />
            <m.span
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.25 }}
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
