'use client';

import { AnimatePresence, m } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { CoinVisual } from '@/games/coin-flip/CoinVisual';
import { REDUCED_FEEDBACK_MS } from '@/games/shared/useRevealTimeline';
import type { GameAnimationProps } from '@/games/types';
import { motionDurationS, motionEase } from '@/shared/lib/motion-tokens';
import { usePrefersReducedMotion } from '@/shared/motion/reduced-motion';

type AnimPhase = 'suspense' | 'flipping' | 'reveal' | 'feedback';

/**
 * Coin Flip animation — CSS-first 3D, Framer Motion only for non-3D elements.
 *
 * Architecture (proven working pattern):
 * - Single perspective container here (NOT in CoinVisual)
 * - No m.div or opacity wrapper around the 3D coin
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
  // The resolver only ever produces CARA or CRUZ (SIDE_NAMES, driven by seed % 2).
  // Anything else is a broken contract, and silently landing on tails would show the
  // wrong face next to the right text — so it says so, like DiceVisual does.
  const face = result.winnerDisplay.toUpperCase();
  if (face !== 'CARA' && face !== 'CRUZ') {
    console.error(
      JSON.stringify({
        action: 'CoinFlipAnimation',
        error: 'unknown_face',
        face: result.winnerDisplay,
      }),
    );
  }
  const isHeads = face === 'CARA';

  const winnerGlow = isHeads ? 'var(--coin-heads-glow)' : 'var(--coin-tails-glow)';

  const reduceMotion = usePrefersReducedMotion();

  // The parent recreates onComplete on every render (React Compiler), so the timers
  // read it through a ref instead of closing over the first identity.
  const onCompleteRef = useRef(onComplete);
  // eslint-disable-next-line react-hooks/refs -- latest-prop ref mirror, read only inside timers
  onCompleteRef.current = onComplete;

  useEffect(() => {
    // The cleanup only clears timers; without this reset a re-run (preference or
    // face change) would restart the chain while the phase stayed mid-flight, and
    // the player would watch a static coin under "flipping" for two seconds.
    setPhase('suspense');
    setRotateY(0);

    if (reduceMotion) {
      // Same contract as every other instant game: the face appears at once and
      // the parent is told once, 500 ms later. No reveal choreography to sit through.
      setRotateY(isHeads ? 0 : 180);
      setPhase('feedback');
      const timer = setTimeout(() => onCompleteRef.current(), REDUCED_FEEDBACK_MS);
      return () => clearTimeout(timer);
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

          const t4 = setTimeout(() => onCompleteRef.current(), 800);
          timers.push(t4);
        }, 500);
        timers.push(t3);
      }, 1500);
      timers.push(t2);
    }, 2000);

    timers.push(t1);
    return () => timers.forEach(clearTimeout);
    // Keyed on the preference and on the face: without a dependency array this
    // effect re-ran on every re-render and restarted the chain, so the coin never
    // got past suspense.
  }, [reduceMotion, isHeads]);

  const isSuspense = phase === 'suspense';
  const isFlipping = phase === 'flipping';
  const showResult = phase === 'reveal' || phase === 'feedback';
  const showFeedback = phase === 'feedback';

  return (
    <div
      role="img"
      data-game-animation
      className="flex flex-col items-center gap-8 motion-reduce:transition-none"
      aria-live="assertive"
      aria-label={showResult ? `Resultado: ${result.winnerDisplay}` : 'Resolviendo duelo...'}
    >
      {/* Coin scene */}
      <div className="relative flex items-center justify-center">
        {/* Suspense pulse ring — Framer Motion OK (not an ancestor of the 3D coin) */}
        <AnimatePresence>
          {isSuspense && (
            <m.div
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
              transition={{
                duration: motionDurationS.loop,
                repeat: Infinity,
                ease: 'linear',
              }}
            />
          )}
        </AnimatePresence>

        {/* Feedback glow — sibling of coin scene, not an ancestor */}
        {showFeedback && (
          <m.div
            className="absolute rounded-full pointer-events-none"
            style={{
              width: 200,
              height: 200,
              background: `radial-gradient(circle, ${winnerGlow} 0%, transparent 70%)`,
            }}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1.2 }}
            transition={{ duration: motionDurationS.interaction, ease: motionEase.interaction }}
          />
        )}

        {/*
          SINGLE perspective container.
          No m.div here — opacity:0 on any ancestor flattens preserve-3d per CSS spec.
          Feedback scale bump is applied via CSS transform directly on this wrapper div.
        */}
        <div
          style={{
            perspective: 800,
            transform: showFeedback ? 'scale(1.1)' : 'scale(1)',
            // Game play timing (2 s suspense + 1.5 s flip) — exempt from the
            // UI contract.  Only the feedback scale bump below is a UI anim.
            transition: showFeedback
              ? `transform ${motionDurationS.interaction}s ease-out`
              : 'none',
          }}
        >
          {/*
            CoinVisual receives:
            - className="animate-coin-spin" during suspense (CSS keyframe, infinite)
            - rotateY=1800+face + CSS transition during flipping
            - static rotateY after flip
            No m.div wrapper — preserves transform-style: preserve-3d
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
            <m.p
              key="waiting"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: motionDurationS.enter, ease: motionEase.out }}
              className="text-sm text-text-muted"
            >
              Resolviendo en cadena…
            </m.p>
          )}

          {isFlipping && (
            <m.p
              key="flipping"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: motionDurationS.enter, ease: motionEase.out }}
              className="text-sm text-text-muted"
            >
              Lanzando la moneda…
            </m.p>
          )}

          {showResult && (
            <m.div
              key="result-text"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{
                duration: motionDurationS.reveal,
                ease: motionEase.reveal,
              }}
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
                <m.span
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: motionDurationS.enter, ease: motionEase.out }}
                  className="text-xs text-text-muted tracking-widest uppercase"
                >
                  gana el duelo
                </m.span>
              )}
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
