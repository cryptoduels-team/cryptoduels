'use client';

/**
 * StatusText component for Higher/Lower game animation.
 * Extracted from HigherLowerAnimation.tsx to reduce main file complexity.
 */

import { AnimatePresence, m } from 'motion/react';
import { spring } from '@/shared/lib/motion';

/** Animation phase enum — only used by StatusText. */
export type HLPhase =
  | 'suspense'
  | 'reveal-player'
  | 'reveal-opponent'
  | 'tied-reveal'
  | 'tie-text'
  | 'reroll-scramble'
  | 'reroll-reveal'
  | 'comparison'
  | 'feedback';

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
  tiedValue,
}: {
  phase: HLPhase;
  myDisplay: number;
  opponentDisplay: number;
  isPlayerWinner: boolean;
  tiedValue: number;
}) {
  return (
    <div className="h-16 flex items-center justify-center">
      <AnimatePresence mode="wait">
        {phase === 'suspense' && (
          <m.p
            key="suspense"
            {...slideIn}
            transition={{ duration: 0.25 }}
            className="text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            Resolviendo en cadena…
          </m.p>
        )}
        {phase === 'reveal-player' && (
          <m.p
            key="reveal-player"
            {...slideIn}
            transition={{ duration: 0.2 }}
            className="text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            Tu número…
          </m.p>
        )}
        {phase === 'reveal-opponent' && (
          <m.p
            key="reveal-opponent"
            {...slideIn}
            transition={{ duration: 0.2 }}
            className="text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            Número del oponente…
          </m.p>
        )}
        {phase === 'tied-reveal' && (
          <m.div
            key="tied-reveal"
            {...scaleIn}
            transition={spring.playful}
            className="flex flex-col items-center gap-1"
          >
            <span
              className="text-3xl font-bold tracking-wider"
              style={displayStyle('var(--text-primary)')}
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
            ¡Empate! Sacando de nuevo…
          </m.p>
        )}
        {phase === 'reroll-scramble' && (
          <m.p
            key="reroll-scramble"
            {...slideIn}
            transition={{ duration: 0.2 }}
            className="text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            Desempate…
          </m.p>
        )}
        {(phase === 'reroll-reveal' || phase === 'comparison') && (
          <m.div
            key="reveal-final"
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
            transition={{ duration: 0.35, ease: 'easeOut' }}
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
              transition={{ delay: 0.1, duration: 0.25 }}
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
