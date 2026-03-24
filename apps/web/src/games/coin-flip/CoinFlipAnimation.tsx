'use client';

import { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { CoinVisual } from '@/games/coin-flip/CoinVisual';
import type { GameAnimationProps } from '@/games/types';

type AnimPhase = 'suspense' | 'flipping' | 'reveal' | 'feedback';

/**
 * Coin Flip animation — fully DECLARATIVE Framer Motion.
 *
 * No useAnimate, no document.getElementById, no imperative timing.
 * Phase state drives animation props directly via motion.div animate prop.
 *
 * Flow: suspense (2s spin) → flipping (1.5s decel) → reveal (result text) → feedback → onComplete
 */
export function CoinFlipAnimation({ result, onComplete }: GameAnimationProps) {
  const [phase, setPhase] = useState<AnimPhase>('suspense');
  const [rotateY, setRotateY] = useState(0);
  const isHeads = result.winnerDisplay === 'HEADS';

  const winnerGlow = isHeads
    ? 'var(--coin-heads-glow)'
    : 'var(--coin-tails-glow)';

  // Detect reduced motion
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Drive phase transitions with timers on mount
  useMountEffect(() => {
    if (prefersReduced) {
      // Instant result
      const faceAngle = isHeads ? 0 : 180;
      setRotateY(faceAngle);
      setPhase('reveal');
      const t1 = setTimeout(() => {
        setPhase('feedback');
        const t2 = setTimeout(onComplete, 500);
        return () => clearTimeout(t2);
      }, 300);
      return () => clearTimeout(t1);
    }

    // Phase 1→2: After 2s suspense, start flip
    const t1 = setTimeout(() => {
      const faceAngle = isHeads ? 0 : 180;
      const totalRotation = 360 * 5 + faceAngle;
      setRotateY(totalRotation);
      setPhase('flipping');

      // Phase 2→3: After 1.5s flip, show result
      const t2 = setTimeout(() => {
        setPhase('reveal');

        // Phase 3→4: After 0.5s reveal, show feedback
        const t3 = setTimeout(() => {
          setPhase('feedback');

          // Phase 4→done: After 0.8s, complete
          const t4 = setTimeout(onComplete, 800);
          timers.push(t4);
        }, 500);
        timers.push(t3);
      }, 1500);
      timers.push(t2);
    }, 2000);

    const timers: ReturnType<typeof setTimeout>[] = [t1];
    return () => timers.forEach(clearTimeout);
  });

  const showResult = phase === 'reveal' || phase === 'feedback';
  const showFeedback = phase === 'feedback';

  const isSuspenseSpin = phase === 'suspense';

  return (
    <div
      className="flex flex-col items-center gap-8"
      aria-live="polite"
      aria-label={showResult ? `Resultado: ${result.winnerDisplay}` : 'Resolviendo duelo...'}
    >
      {/* Coin */}
      <div className="relative flex items-center justify-center">
        {/* Suspense pulse ring */}
        <AnimatePresence>
          {isSuspenseSpin && (
            <motion.div
              key="pulse-ring"
              className="absolute rounded-full"
              style={{
                width: 200,
                height: 200,
                border: '2px solid var(--accent-border-translucent)',
              }}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: [0.5, 0.15], scale: [1, 1.3] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1, repeat: Infinity, ease: 'easeOut' }}
            />
          )}
        </AnimatePresence>

        {/* Feedback glow */}
        {showFeedback && (
          <motion.div
            className="absolute rounded-full"
            style={{
              width: 200,
              height: 200,
              background: `radial-gradient(circle, ${winnerGlow} 0%, transparent 70%)`,
            }}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1.2 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
          />
        )}

        {/* Coin wrapper with perspective */}
        <div style={{ perspective: 800 }}>
          <motion.div
            style={{
              transformStyle: 'preserve-3d',
              willChange: isSuspenseSpin || phase === 'flipping' ? 'transform' : 'auto',
            }}
            animate={
              showFeedback
                ? { scale: 1.1 }
                : { scale: 1 }
            }
            transition={
              showFeedback
                ? { type: 'spring', stiffness: 300, damping: 15 }
                : { duration: 0.2 }
            }
          >
            {/*
              Suspense: CSS keyframe animation (fast spin, infinite)
              Flipping: Framer Motion controls rotateY via CoinVisual prop
              After flip: static at final angle
            */}
            <div className={isSuspenseSpin ? 'animate-coin-spin' : ''}>
              <CoinVisual
                rotateY={isSuspenseSpin ? 0 : rotateY}
                glowColor={showFeedback ? winnerGlow : undefined}
                size={160}
                transition={
                  phase === 'flipping'
                    ? 'transform 1.5s cubic-bezier(0.22, 1, 0.36, 1)'
                    : 'none'
                }
              />
            </div>
          </motion.div>
        </div>
      </div>

      {/* Status text */}
      <div className="h-16 flex items-center justify-center">
        <AnimatePresence mode="wait">
          {isSuspenseSpin && (
            <motion.p
              key="waiting"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
              className="text-sm text-text-muted"
            >
              Resolviendo en cadena...
            </motion.p>
          )}

          {phase === 'flipping' && (
            <motion.p
              key="flipping"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="text-sm text-text-muted"
            >
              Lanzando la moneda...
            </motion.p>
          )}

          {showResult && (
            <motion.div
              key="result-text"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              className="flex flex-col items-center gap-1"
            >
              <span
                className="text-3xl font-bold tracking-wider"
                style={{
                  fontFamily: 'var(--font-display)',
                  color: isHeads ? 'var(--coin-heads-bg)' : 'var(--coin-tails-bg)',
                  textShadow: showFeedback ? `0 0 24px ${winnerGlow}` : undefined,
                }}
              >
                {result.winnerDisplay}
              </span>

              {showFeedback && (
                <motion.span
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1, duration: 0.25 }}
                  className="text-xs text-text-muted tracking-widest uppercase"
                >
                  gana el duelo
                </motion.span>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
