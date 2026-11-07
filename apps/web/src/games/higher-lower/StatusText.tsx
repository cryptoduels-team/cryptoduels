'use client';

/**
 * StatusText — the one-line narration under the Higher/Lower reveal.
 *
 * Normal flow: suspense → reveal-player → reveal-opponent → comparison → feedback
 *
 * The three "waiting" phases said the same markup twice before; they are one
 * component driven by a lookup table now, so a new phase is one line, not a
 * copied block.
 */

import { AnimatePresence, m } from 'motion/react';
import { spring } from '@/shared/lib/motion';
import { motionDurationS, motionEase } from '@/shared/lib/motion-tokens';

/**
 * Animation phases, in reveal order.
 *
 * The order is the contract: the reveal flags in HigherLowerAnimation are
 * derived from a phase's index here, so adding a phase in the wrong place
 * changes what players see. One list, typed from itself, so a new phase cannot
 * exist in the type but be missing from the order.
 */
export const PHASES = [
  'suspense',
  'reveal-player',
  'reveal-opponent',
  'comparison',
  'feedback',
] as const;

export type HLPhase = (typeof PHASES)[number];

const slideIn = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
} as const;

const displayStyle = (color: string) => ({ fontFamily: 'var(--font-display)', color }) as const;

/** In-progress copy: the phases that only narrate what is happening. */
const PENDING_COPY: Partial<Record<HLPhase, string>> = {
  suspense: 'Resolviendo en cadena…',
  'reveal-player': 'Tu número…',
  'reveal-opponent': 'Número del oponente…',
};

/** The score line, identical in the comparison and feedback phases. */
function ScoreLine({
  myDisplay,
  opponentDisplay,
  glow,
}: {
  myDisplay: number;
  opponentDisplay: number;
  glow: boolean;
}) {
  return (
    <span
      className="text-3xl font-bold tracking-wider"
      style={{
        ...displayStyle('var(--accent)'),
        ...(glow ? { textShadow: '0 0 24px var(--accent-border-translucent)' } : {}),
      }}
    >
      {myDisplay} vs {opponentDisplay}
    </span>
  );
}

export function StatusText({
  phase,
  myDisplay,
  opponentDisplay,
  isPlayerWinner,
}: {
  phase: HLPhase;
  myDisplay: number;
  opponentDisplay: number;
  isPlayerWinner: boolean;
}) {
  const pendingCopy = PENDING_COPY[phase];

  return (
    <div className="h-16 flex items-center justify-center">
      <AnimatePresence mode="wait">
        {pendingCopy && (
          <m.p
            key={phase}
            {...slideIn}
            transition={{ duration: motionDurationS.enter, ease: motionEase.out }}
            className="text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            {pendingCopy}
          </m.p>
        )}

        {phase === 'comparison' && (
          <m.div
            key="reveal-final"
            initial={slideIn.initial}
            animate={slideIn.animate}
            transition={spring.playful}
            className="flex flex-col items-center gap-1"
          >
            <ScoreLine myDisplay={myDisplay} opponentDisplay={opponentDisplay} glow={false} />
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
            <ScoreLine myDisplay={myDisplay} opponentDisplay={opponentDisplay} glow />
            <m.span
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: motionDurationS.enter, ease: motionEase.out }}
              className="text-xs tracking-widest uppercase"
              style={{ color: 'var(--text-muted)' }}
            >
              {isPlayerWinner ? '¡Has ganado el duelo!' : 'Has perdido el duelo'}
            </m.span>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
