'use client';

/**
 * StatusText component for Rock-Paper-Scissors game animation.
 * Extracted from RockPaperScissorsAnimation.tsx to reduce main file complexity.
 *
 * Normal flow: suspense → reveal-player → reveal-opponent → comparison → feedback
 */

import { AnimatePresence, m } from 'motion/react';
import { spring } from '@/shared/lib/motion';
import { motionDurationS, motionEase } from '@/shared/lib/motion-tokens';

/** Animation phases — every member is reachable from RockPaperScissorsAnimation. */
export type RPSPhase = 'suspense' | 'reveal-player' | 'reveal-opponent' | 'comparison' | 'feedback';

const slideIn = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
} as const;
const scaleIn = {
  initial: { opacity: 0, scale: 0.6 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, y: -8 },
} as const;
const displayStyle = (color: string) => ({ fontFamily: 'var(--font-display)', color }) as const;

export function StatusText({
  phase,
  myDisplay,
  opponentDisplay,
  isPlayerWinner,
}: {
  phase: RPSPhase;
  myDisplay: string;
  opponentDisplay: string;
  isPlayerWinner: boolean;
}) {
  return (
    <div className="h-16 flex items-center justify-center">
      <AnimatePresence mode="wait">
        {phase === 'suspense' && (
          <m.p
            key="suspense"
            {...slideIn}
            transition={{ duration: motionDurationS.enter, ease: motionEase.out }}
            className="text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            Asignando elementos…
          </m.p>
        )}
        {phase === 'reveal-player' && (
          <m.p
            key="reveal-player"
            {...slideIn}
            transition={{ duration: motionDurationS.enter, ease: motionEase.out }}
            className="text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            Tu elemento…
          </m.p>
        )}
        {phase === 'reveal-opponent' && (
          <m.p
            key="reveal-opponent"
            {...slideIn}
            transition={{ duration: motionDurationS.enter, ease: motionEase.out }}
            className="text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            Elemento del oponente…
          </m.p>
        )}
        {phase === 'comparison' && (
          <m.div
            key="comparison"
            {...scaleIn}
            transition={spring.playful}
            className="flex flex-col items-center gap-1"
          >
            <span
              className="text-3xl font-bold tracking-wider"
              style={displayStyle('var(--accent)')}
            >
              {myDisplay} vs {opponentDisplay}
            </span>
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
            <span
              className="text-3xl font-bold tracking-wider"
              style={{
                ...displayStyle('var(--accent)'),
                textShadow: '0 0 24px var(--accent-border-translucent)',
              }}
            >
              {myDisplay} vs {opponentDisplay}
            </span>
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
