'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { CoinVisual } from '@/games/coin-flip/CoinVisual';
import type { GameAnimationProps } from '@/games/types';
import { useMountEffect } from '@/shared/hooks/useMountEffect';

type AnimPhase = 'suspense' | 'flipping' | 'reveal' | 'feedback';

/**
 * Coin Flip animation — CSS-first 3D, Framer Motion only for non-3D elements.
 *
 * Architecture (proven working pattern):
 * - Single perspective container here (NOT in CoinVisual)
 * - No motion.div or opacity wrapper around the 3D coin
 *   (opacity on ancestor forces transform-style: flat per CSS spec)
 * - Suspense spin: CSS @keyframe class toggle on the coin body
 * - Flip: CSS transition on rotateY prop
 * - Framer Motion: ONLY text, glow, pulse ring (non-3D elements)
 *
 * Flow: suspense (2s CSS spin) → flipping (1.5s CSS transition) → reveal → feedback → onComplete
 */
export function CoinFlipAnimation({ result, onComplete }: GameAnimationProps) {
  const [phase, setPhase] = useState<AnimPhase>('suspense');
  const [rotateY, setRotateY] = useState(0);
  const isHeads = result.winnerDisplay === 'CARA';

  const winnerGlow = isHeads ? 'var(--coin-heads-glow)' : 'var(--coin-tails-glow)';

  // Game animations ALWAYS play — they are core gameplay, not decorative.
  // prefers-reduced-motion is respected for UI transitions (landing, page nav)
  // but NOT for game result animations where seeing the outcome is essential.
  // Users who need accommodation can use data-reduce-motion="true" on <html>
  // which we check separately for an explicit opt-out.
  const forceSkip =
    typeof document !== 'undefined' && document.documentElement.dataset.reduceMotion === 'true';

  useMountEffect(() => {
    if (forceSkip) {
      // Only skip if explicitly requested via data attribute (not OS preference)
      const faceAngle = isHeads ? 0 : 180;
      setRotateY(faceAngle);
      setPhase('reveal');
      let skipT2: ReturnType<typeof setTimeout> | null = null;
      const skipT1 = setTimeout(() => {
        setPhase('feedback');
        skipT2 = setTimeout(onComplete, 500);
      }, 300);
      return () => {
        clearTimeout(skipT1);
        if (skipT2 !== null) clearTimeout(skipT2);
      };
    }

    const timers: ReturnType<typeof setTimeout>[] = [];

    // Phase 1→2: After 2s suspense spin, start the flip
    const t1 = setTimeout(() => {
      const faceAngle = isHeads ? 0 : 180;
      // 5 full rotations + land on the correct face
      setRotateY(360 * 5 + faceAngle);
      setPhase('flipping');

      // Phase 2→3: CSS transition duration is 1.5s
      const t2 = setTimeout(() => {
        setPhase('reveal');

        const t3 = setTimeout(() => {
          setPhase('feedback');

          const t4 = setTimeout(onComplete, 800);
          timers.push(t4);
        }, 500);
        timers.push(t3);
      }, 1500);
      timers.push(t2);
    }, 2000);

    timers.push(t1);
    return () => timers.forEach(clearTimeout);
  });

  const isSuspense = phase === 'suspense';
  const isFlipping = phase === 'flipping';
  const showResult = phase === 'reveal' || phase === 'feedback';
  const showFeedback = phase === 'feedback';

  return (
    <div
      role="img"
      data-game-animation
      className="flex flex-col items-center gap-8"
      aria-live="assertive"
      aria-label={showResult ? `Resultado: ${result.winnerDisplay}` : 'Resolviendo duelo...'}
    >
      {/* Coin scene */}
      <div className="relative flex items-center justify-center">
        {/* Suspense pulse ring — Framer Motion OK (not an ancestor of the 3D coin) */}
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

        {/* Feedback glow — sibling of coin scene, not an ancestor */}
        {showFeedback && (
          <motion.div
            className="absolute rounded-full pointer-events-none"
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

        {/*
          SINGLE perspective container.
          No motion.div here — opacity:0 on any ancestor flattens preserve-3d per CSS spec.
          Feedback scale bump is applied via CSS transform directly on this wrapper div.
        */}
        <div
          style={{
            perspective: 800,
            transform: showFeedback ? 'scale(1.1)' : 'scale(1)',
            transition: showFeedback ? 'transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)' : 'none',
          }}
        >
          {/*
            CoinVisual receives:
            - className="animate-coin-spin" during suspense (CSS keyframe, infinite)
            - rotateY=1800+face + CSS transition during flipping
            - static rotateY after flip
            No motion.div wrapper — preserves transform-style: preserve-3d
          */}
          <CoinVisual
            rotateY={isSuspense ? 0 : rotateY}
            size={160}
            className={isSuspense ? 'animate-coin-spin' : ''}
            transition={isFlipping ? 'transform 1.5s cubic-bezier(0.22, 1, 0.36, 1)' : 'none'}
          />
        </div>
      </div>

      {/* Status text — Framer Motion OK (not part of 3D context) */}
      <div className="h-16 flex items-center justify-center">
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

          {isFlipping && (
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
