'use client';

import { AnimatePresence, m } from 'framer-motion';
import { DiceVisual } from '@/games/dice/DiceVisual';
import type { DieFace } from '@/games/dice/dice-faces';
import type { DicePhase } from '@/games/dice/useDicePhaseSequence';

interface DiceFieldProps {
  phase: DicePhase;
  myFace: DieFace;
  opponentFace: DieFace;
  isPlayerWinner: boolean;
}

/**
 * Two dice side by side with pulse ring + winner glow.
 *
 * Pure presentational component. Each die lives in its own perspective container
 * so the CSS 3D rotation survives across animation phases (a shared ancestor with
 * opacity would flatten preserve-3d per CSS spec).
 */
export function DiceField({ phase, myFace, opponentFace, isPlayerWinner }: DiceFieldProps) {
  const isSuspense = phase === 'suspense';
  const isRerollTumble = phase === 'reroll-tumble';
  const isRolling = isSuspense || isRerollTumble;
  const showFeedback = phase === 'feedback';

  return (
    <div className="relative flex items-center justify-center gap-8 py-8">
      <AnimatePresence>
        {isSuspense && (
          <m.div
            key="pulse-ring"
            className="absolute rounded-full"
            style={{
              width: 220,
              height: 120,
              border: '2px solid var(--accent-border-translucent)',
            }}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: [0.5, 0.15], scale: [1, 1.2] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1, repeat: Infinity, ease: 'easeOut' }}
          />
        )}
      </AnimatePresence>

      {showFeedback && (
        <m.div
          className="absolute rounded-full pointer-events-none"
          style={{
            width: 260,
            height: 140,
            background: `radial-gradient(ellipse, var(--dice-glow-win) 0%, transparent 70%)`,
          }}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1.2 }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
        />
      )}

      <div
        style={{
          perspective: 600,
          transform: showFeedback ? (isPlayerWinner ? 'scale(1.1)' : 'scale(0.95)') : 'scale(1)',
          transition: showFeedback ? 'transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)' : 'none',
          opacity: showFeedback && !isPlayerWinner ? 0.5 : 1,
        }}
      >
        <DiceVisual face={myFace} size={80} isRolling={isRolling} />
      </div>

      <m.span
        className="text-lg font-bold text-text-dimmed select-none"
        style={{ fontFamily: 'var(--font-display)' }}
        animate={{ opacity: isRolling ? 0.5 : 1 }}
        transition={{ duration: 0.3 }}
      >
        vs
      </m.span>

      <div
        style={{
          perspective: 600,
          transform: showFeedback ? (isPlayerWinner ? 'scale(0.95)' : 'scale(1.1)') : 'scale(1)',
          transition: showFeedback ? 'transform 0.3s ease-out' : 'none',
          opacity: showFeedback && isPlayerWinner ? 0.5 : 1,
        }}
      >
        <DiceVisual
          face={opponentFace}
          size={80}
          isRolling={isRolling}
          isDimmed={showFeedback && isPlayerWinner}
        />
      </div>
    </div>
  );
}
