'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { spring } from '@/shared/lib/motion';
import { DiceVisual } from '@/games/dice/DiceVisual';
import type { GameAnimationProps } from '@/games/types';

/**
 * Dice duel animation — CSS-first 3D, Framer Motion only for non-3D elements.
 *
 * Architecture (mirrors CoinFlipAnimation):
 * - Each die in its OWN perspective container (NOT shared)
 * - No motion.div wrapping 3D elements (opacity ancestor flattens preserve-3d)
 * - Tumble spin: CSS @keyframe class toggle on the die body
 * - Reveal: CSS transition on transform via FACE_ROTATIONS
 * - Framer Motion: ONLY text, glow, pulse ring (non-3D elements)
 *
 * Flow: suspense (2s tumble) → rolling (2s settling) → [tie?] → reveal → feedback → onComplete
 */

type DicePhase = 'suspense' | 'rolling' | 'reveal' | 'tie' | 'feedback';

export function DiceAnimation({ result, onComplete }: GameAnimationProps) {
  const [phase, setPhase] = useState<DicePhase>('suspense');

  // Validated: resolver.ts guarantees winnerDisplay/loserDisplay are "1"-"6"
  const rawWinner = Number(result.winnerDisplay);
  const rawLoser = Number(result.loserDisplay);
  const winnerRoll = (rawWinner >= 1 && rawWinner <= 6 ? rawWinner : 1) as 1 | 2 | 3 | 4 | 5 | 6;
  const loserRoll = (rawLoser >= 1 && rawLoser <= 6 ? rawLoser : 1) as 1 | 2 | 3 | 4 | 5 | 6;
  const isTie = result.winnerDisplay === result.loserDisplay;

  // Game animations ALWAYS play — they are core gameplay, not decorative.
  // prefers-reduced-motion is respected for UI transitions but NOT for game results.
  // Users who need accommodation use data-reduce-motion="true" on <html>.
  const forceSkip =
    typeof document !== 'undefined' && document.documentElement.dataset.reduceMotion === 'true';

  useMountEffect(() => {
    if (forceSkip) {
      setPhase('feedback');
      const t = setTimeout(onComplete, 500);
      return () => clearTimeout(t);
    }

    const timers: ReturnType<typeof setTimeout>[] = [];
    const tieDelay = isTie ? 500 : 0;

    // Phase: suspense → rolling (dice settle from tumble to final face)
    timers.push(setTimeout(() => setPhase('rolling'), 2000));

    // Phase: rolling → tie or reveal
    timers.push(setTimeout(() => setPhase(isTie ? 'tie' : 'reveal'), 4000));

    // Phase: tie → reveal (extra beat for tie text)
    if (isTie) {
      timers.push(setTimeout(() => setPhase('reveal'), 4500));
    }

    // Phase: reveal → feedback
    timers.push(setTimeout(() => setPhase('feedback'), 5000 + tieDelay));

    // Complete
    timers.push(setTimeout(() => onComplete(), 5800 + tieDelay));

    return () => timers.forEach(clearTimeout);
  });

  const isSuspense = phase === 'suspense';
  const showResult = phase === 'reveal' || phase === 'feedback';
  const showFeedback = phase === 'feedback';

  return (
    <div
      data-game-animation
      className="flex flex-col items-center gap-6"
      aria-live="assertive"
      aria-label={
        showResult
          ? `Resultado: ${result.winnerDisplay} contra ${result.loserDisplay}`
          : 'Resolviendo duelo...'
      }
    >
      {/* Two dice side by side */}
      <div className="relative flex items-center justify-center gap-8 py-8">
        {/* Pulse ring — Framer Motion OK (sibling, not ancestor of 3D) */}
        <AnimatePresence>
          {isSuspense && (
            <motion.div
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

        {/* Winner glow — sibling, not ancestor */}
        {showFeedback && (
          <motion.div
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

        {/* Winner die */}
        <div
          style={{
            perspective: 600,
            transform: showFeedback ? 'scale(1.1)' : 'scale(1)',
            transition: showFeedback ? 'transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)' : 'none',
          }}
        >
          <DiceVisual
            face={winnerRoll}
            size={80}
            isRolling={isSuspense}
          />
        </div>

        {/* VS divider */}
        <motion.span
          className="text-lg font-bold text-text-dimmed select-none"
          style={{ fontFamily: 'var(--font-display)' }}
          animate={{ opacity: isSuspense ? 0.5 : 1 }}
          transition={{ duration: 0.3 }}
        >
          vs
        </motion.span>

        {/* Loser die */}
        <div
          style={{
            perspective: 600,
            transform: showFeedback ? 'scale(0.95)' : 'scale(1)',
            transition: showFeedback ? 'transform 0.3s ease-out' : 'none',
          }}
        >
          <DiceVisual
            face={loserRoll}
            size={80}
            isRolling={isSuspense}
          />
        </div>
      </div>

      {/* Status text — Framer Motion OK (not part of 3D context) */}
      <div className="h-16 flex items-center justify-center">
        <AnimatePresence mode="wait">
          {phase === 'suspense' && (
            <motion.p
              key="suspense"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
              className="text-sm text-text-muted"
            >
              Lanzando los dados...
            </motion.p>
          )}

          {phase === 'rolling' && (
            <motion.p
              key="rolling"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="text-sm text-text-muted"
            >
              Resolviendo...
            </motion.p>
          )}

          {phase === 'tie' && (
            <motion.p
              key="tie"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, y: -8 }}
              transition={spring.bouncy}
              className="text-sm font-bold"
              style={{ color: 'var(--warning)', fontFamily: 'var(--font-display)' }}
            >
              ¡Empate! Desempatando...
            </motion.p>
          )}

          {phase === 'reveal' && (
            <motion.div
              key="reveal"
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
                  color: 'var(--dice-bg)',
                }}
              >
                {winnerRoll} vs {loserRoll}
              </span>
            </motion.div>
          )}

          {phase === 'feedback' && (
            <motion.div
              key="feedback"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              className="flex flex-col items-center gap-1"
            >
              <span
                className="text-3xl font-bold tracking-wider"
                style={{
                  fontFamily: 'var(--font-display)',
                  color: 'var(--dice-bg)',
                  textShadow: `0 0 24px var(--dice-glow-win)`,
                }}
              >
                {winnerRoll} vs {loserRoll}
              </span>
              <motion.span
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1, duration: 0.25 }}
                className="text-xs text-text-muted tracking-widest uppercase"
              >
                gana el duelo
              </motion.span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
