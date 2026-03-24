'use client';

import { useState, useRef } from 'react';
import { motion, AnimatePresence, useAnimate } from 'framer-motion';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { CoinVisual } from '@/games/coin-flip/CoinVisual';
import type { GameAnimationProps } from '@/games/types';

type AnimPhase = 'suspense' | 'flipping' | 'landed' | 'reveal' | 'feedback';

/**
 * Full coin flip animation sequence:
 * 1. Suspense spin — continuous rotateY loop (Infinity)
 * 2. Dramatic flip — 5 full rotations decelerating to final face
 * 3. Spring landing — bounce on final face
 * 4. Result reveal — "HEADS" / "TAILS" text fades in with scale
 * 5. Feedback — winner glows, loser dims
 * 6. Calls onComplete after ~0.5s hold
 *
 * Total: ~4-5 seconds (skippable with prefers-reduced-motion).
 */
export function CoinFlipAnimation({ result, onComplete }: GameAnimationProps) {
  const [scope, animate] = useAnimate();
  const [animPhase, setAnimPhase] = useState<AnimPhase>('suspense');
  const suspenseRef = useRef<ReturnType<typeof animate> | null>(null);
  const isHeads = result.winnerDisplay === 'HEADS';

  useMountEffect(() => {
    // Detect reduced motion preference
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setAnimPhase('reveal');
      const timer = setTimeout(() => {
        setAnimPhase('feedback');
        setTimeout(onComplete, 500);
      }, 300);
      return () => clearTimeout(timer);
    }

    // Track timers for cleanup
    let flipTimer: ReturnType<typeof setTimeout>;
    let doneTimer: ReturnType<typeof setTimeout>;

    // Wait for AnimatePresence enter transition (300ms) before starting animation
    const startDelay = setTimeout(async () => {
      const el = document.getElementById('coin-flip-body');
      if (!el) return;

      // Phase 1: Suspense spin — fast continuous loop
      suspenseRef.current = animate(
        '#coin-flip-body',
        { rotateY: [0, 360] },
        { duration: 0.4, repeat: Infinity, ease: 'linear' },
      ) as ReturnType<typeof animate>;

      // Phase 2: After 2s suspense, flip to result
      flipTimer = setTimeout(async () => {
        (suspenseRef.current as { stop: () => void } | null)?.stop?.();
        setAnimPhase('flipping');

        const faceAngle = isHeads ? 0 : 180;
        const totalRotation = 360 * 5 + faceAngle;

        await animate(
          '#coin-flip-body',
          { rotateY: totalRotation },
          { duration: 1.5, ease: [0.22, 1, 0.36, 1] },
        );

        // Phase 3: Spring landing bounce
        setAnimPhase('landed');
        await animate(
          '#coin-flip-body',
          { rotateY: [totalRotation, totalRotation - 12, totalRotation] },
          { duration: 0.35, ease: 'easeOut' },
        );

        // Phase 4: Result text reveal
        // Set phase first, then wait for React to render #coin-result-text
        setAnimPhase('reveal');
        await new Promise((r) => requestAnimationFrame(r));

        const resultEl = document.getElementById('coin-result-text');
        if (resultEl) {
          await animate(
            '#coin-result-text',
            { opacity: [0, 1], scale: [0.6, 1.08, 1] },
            { duration: 0.45, ease: 'easeOut' },
          );
        }

        // Phase 5: Feedback + complete
        setAnimPhase('feedback');
        doneTimer = setTimeout(onComplete, 600);
      }, 2000);
    }, 350);

    return () => {
      clearTimeout(startDelay);
      clearTimeout(flipTimer);
      clearTimeout(doneTimer);
      (suspenseRef.current as { stop: () => void } | null)?.stop?.();
    };
  });

  const winnerGlow = isHeads
    ? 'var(--coin-heads-glow)'
    : 'var(--coin-tails-glow)';

  const isSuspense = animPhase === 'suspense';
  const showResult = animPhase === 'reveal' || animPhase === 'feedback';
  const showFeedback = animPhase === 'feedback';

  return (
    <div
      ref={scope}
      className="flex flex-col items-center gap-8"
      aria-live="polite"
      aria-label={
        showResult
          ? `Resultado: ${result.winnerDisplay}`
          : 'Resolviendo duelo...'
      }
    >
      {/* Coin */}
      <div className="relative flex items-center justify-center">
        {/* Suspense pulse ring */}
        <AnimatePresence>
          {isSuspense && (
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

        {/* Perspective wrapper — required so Framer Motion rotateY renders in 3D */}
        <div style={{ perspective: 800 }}>
          {/* Coin with will-change only during active animation */}
          <motion.div
            id="coin-flip-body"
            style={{
              willChange: showFeedback ? 'auto' : 'transform',
              transformStyle: 'preserve-3d',
            }}
            animate={
              showFeedback
                ? { scale: 1.12 }
                : { scale: 1 }
            }
            transition={
              showFeedback
                ? { type: 'spring', stiffness: 300, damping: 15, mass: 0.8 }
                : { type: 'spring', stiffness: 200, damping: 20 }
            }
          >
            <CoinVisual
              rotateY={0}
              glowColor={showFeedback ? winnerGlow : undefined}
              size={160}
            />
          </motion.div>
        </div>
      </div>

      {/* Status text */}
      <div className="h-12 flex items-center justify-center">
        <AnimatePresence mode="wait">
          {isSuspense && (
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

          {(animPhase === 'flipping' || animPhase === 'landed') && (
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
              key="result"
              id="coin-result-text"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              className="flex flex-col items-center gap-1"
            >
              <span
                className="text-3xl font-bold tracking-wider"
                style={{
                  fontFamily: 'var(--font-display)',
                  color: isHeads
                    ? 'var(--coin-heads-bg)'
                    : 'var(--coin-tails-bg)',
                  textShadow: showFeedback
                    ? `0 0 24px ${winnerGlow}`
                    : undefined,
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
