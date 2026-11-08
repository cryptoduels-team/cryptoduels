'use client';

import { AnimatePresence, m } from 'motion/react';
import { DiceVisual } from '@/games/dice/DiceVisual';
import type { DieFace } from '@/games/dice/dice-faces';
import type { DicePhase } from '@/games/dice/useDicePhaseSequence';
import { motionDurationS, motionEase } from '@/shared/lib/motion-tokens';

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
  const isRolling = isSuspense;
  const showFeedback = phase === 'feedback';
  // Game play timing handled by useDicePhaseSequence hook — exempt from UI contract.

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
            transition={{
              duration: motionDurationS.loop,
              repeat: Infinity,
              ease: 'linear',
            }}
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
          transition={{ duration: motionDurationS.interaction, ease: motionEase.interaction }}
        />
      )}

      <div
        style={{
          perspective: 600,
          transform: showFeedback ? (isPlayerWinner ? 'scale(1.1)' : 'scale(0.95)') : 'scale(1)',
          transition: showFeedback ? `transform ${motionDurationS.interaction}s ease-out` : 'none',
          opacity: showFeedback && !isPlayerWinner ? 0.5 : 1,
        }}
      >
        <DiceVisual face={myFace} size={80} isRolling={isRolling} />
      </div>

      <m.span
        className="text-lg font-bold text-text-dimmed select-none"
        style={{ fontFamily: 'var(--font-display)' }}
        animate={{ opacity: isRolling ? 0.5 : 1 }}
        transition={{ duration: motionDurationS.enter, ease: motionEase.out }}
      >
        vs
      </m.span>

      <div
        style={{
          perspective: 600,
          transform: showFeedback ? (isPlayerWinner ? 'scale(0.95)' : 'scale(1.1)') : 'scale(1)',
          transition: showFeedback ? `transform ${motionDurationS.interaction}s ease-out` : 'none',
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
