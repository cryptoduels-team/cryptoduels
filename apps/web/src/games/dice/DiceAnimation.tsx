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
 * Flow WITHOUT tie:
 *   suspense(2s) -> rolling(2s) -> reveal(1s) -> feedback(0.8s)
 *
 * Flow WITH tie:
 *   suspense(2s) -> rolling(1.5s) -> tied-reveal(1s) -> tie-text(0.5s)
 *   -> reroll-tumble(1.5s) -> reroll-reveal(1s) -> feedback(0.8s)
 */

type DicePhase =
  | 'suspense'
  | 'rolling'
  | 'tied-reveal'
  | 'tie-text'
  | 'reroll-tumble'
  | 'reroll-reveal'
  | 'reveal'
  | 'feedback';

export function DiceAnimation({ result, playerAddress, onComplete }: GameAnimationProps) {
  const [phase, setPhase] = useState<DicePhase>('suspense');

  // Validated: resolver.ts guarantees winnerDisplay/loserDisplay are "1"-"6"
  const rawWinner = Number(result.winnerDisplay);
  const rawLoser = Number(result.loserDisplay);
  const winnerRoll = (rawWinner >= 1 && rawWinner <= 6 ? rawWinner : 1) as 1 | 2 | 3 | 4 | 5 | 6;
  const loserRoll = (rawLoser >= 1 && rawLoser <= 6 ? rawLoser : 1) as 1 | 2 | 3 | 4 | 5 | 6;

  // Map winner/loser to "you" and "opponent"
  const isPlayerWinner = result.winnerId === playerAddress;
  const myRoll = isPlayerWinner ? winnerRoll : loserRoll;
  const opponentRoll = isPlayerWinner ? loserRoll : winnerRoll;
  const isTie = result.winnerDisplay === result.loserDisplay;

  // For tie re-roll animation, we need to show different numbers.
  // The seed is embedded in the result — extract re-roll visuals from it.
  // We store them as state derived once; for the re-roll we use the actual winner/loser
  // display to determine who "wins" the visual re-roll.
  const tiedValue = isTie ? winnerRoll : (1 as 1 | 2 | 3 | 4 | 5 | 6);

  // Re-roll faces: winner shows 6, loser shows 1 for maximum visual drama.
  // This is cosmetic — the actual result comes from the VRF seed, not the re-roll display.
  const REROLL_WINNER_FACE = 6 as 1 | 2 | 3 | 4 | 5 | 6;
  const REROLL_LOSER_FACE = 1 as 1 | 2 | 3 | 4 | 5 | 6;

  // Game animations ALWAYS play — they are core gameplay, not decorative.
  const forceSkip =
    typeof document !== 'undefined' && document.documentElement.dataset.reduceMotion === 'true';

  useMountEffect(() => {
    if (forceSkip) {
      setPhase('feedback');
      const t = setTimeout(onComplete, 500);
      return () => clearTimeout(t);
    }

    const timers: ReturnType<typeof setTimeout>[] = [];
    let elapsed = 0;

    const schedule = (fn: () => void, delay: number) => {
      elapsed += delay;
      timers.push(setTimeout(fn, elapsed));
    };

    if (isTie) {
      // Tie flow: suspense -> rolling -> tied-reveal -> tie-text -> reroll-tumble -> reroll-reveal -> feedback -> complete
      schedule(() => setPhase('rolling'), 2000);
      schedule(() => setPhase('tied-reveal'), 1500);
      schedule(() => setPhase('tie-text'), 1000);
      schedule(() => setPhase('reroll-tumble'), 500);
      schedule(() => setPhase('reroll-reveal'), 1500);
      schedule(() => setPhase('feedback'), 1000);
      schedule(() => onComplete(), 800);
    } else {
      // Normal flow: suspense -> rolling -> reveal -> feedback -> complete
      schedule(() => setPhase('rolling'), 2000);
      schedule(() => setPhase('reveal'), 2000);
      schedule(() => setPhase('feedback'), 1000);
      schedule(() => onComplete(), 800);
    }

    return () => timers.forEach(clearTimeout);
  });

  const isSuspense = phase === 'suspense';
  const isTiedReveal = phase === 'tied-reveal';
  const isTieText = phase === 'tie-text';
  const isRerollTumble = phase === 'reroll-tumble';
  const isRerollReveal = phase === 'reroll-reveal';
  const showFinalResult = phase === 'reveal' || phase === 'feedback';
  const showFeedback = phase === 'feedback';

  // Determine which face each die shows based on current phase.
  // Left die = "Tu", Right die = "Oponente". Mapped via playerAddress.
  const getMyFace = (): 1 | 2 | 3 | 4 | 5 | 6 => {
    if (isTiedReveal || isTieText) return tiedValue;
    if (isRerollReveal || showFinalResult) {
      if (!isTie) return myRoll;
      return isPlayerWinner ? REROLL_WINNER_FACE : REROLL_LOSER_FACE;
    }
    return myRoll;
  };

  const getOpponentFace = (): 1 | 2 | 3 | 4 | 5 | 6 => {
    if (isTiedReveal || isTieText) return tiedValue;
    if (isRerollReveal || showFinalResult) {
      if (!isTie) return opponentRoll;
      return isPlayerWinner ? REROLL_LOSER_FACE : REROLL_WINNER_FACE;
    }
    return opponentRoll;
  };

  const myFace = getMyFace();
  const opponentFace = getOpponentFace();

  // Display values for text
  const displayMy = showFinalResult
    ? (isTie ? (isPlayerWinner ? REROLL_WINNER_FACE : REROLL_LOSER_FACE) : myRoll)
    : myFace;
  const displayOpponent = showFinalResult
    ? (isTie ? (isPlayerWinner ? REROLL_LOSER_FACE : REROLL_WINNER_FACE) : opponentRoll)
    : opponentFace;

  return (
    <div
      data-game-animation
      className="flex flex-col items-center gap-6"
      aria-live="assertive"
      aria-label={
        showFinalResult
          ? `Resultado: Tú ${displayMy} — Oponente ${displayOpponent}`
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

        {/* Your die (left) */}
        <div
          style={{
            perspective: 600,
            transform: showFeedback ? (isPlayerWinner ? 'scale(1.1)' : 'scale(0.95)') : 'scale(1)',
            transition: showFeedback ? 'transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)' : 'none',
            opacity: showFeedback && !isPlayerWinner ? 0.5 : 1,
          }}
        >
          <DiceVisual
            face={myFace}
            size={80}
            isRolling={isSuspense || isRerollTumble}
          />
        </div>

        {/* VS divider */}
        <motion.span
          className="text-lg font-bold text-text-dimmed select-none"
          style={{ fontFamily: 'var(--font-display)' }}
          animate={{ opacity: isSuspense || isRerollTumble ? 0.5 : 1 }}
          transition={{ duration: 0.3 }}
        >
          vs
        </motion.span>

        {/* Opponent die (right) */}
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
            isRolling={isSuspense || isRerollTumble}
            isDimmed={showFeedback && isPlayerWinner}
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

          {phase === 'tied-reveal' && (
            <motion.div
              key="tied-reveal"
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
                  color: 'var(--text-primary)',
                }}
              >
                {tiedValue} vs {tiedValue}
              </span>
            </motion.div>
          )}

          {phase === 'tie-text' && (
            <motion.p
              key="tie-text"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, y: -8 }}
              transition={spring.bouncy}
              className="text-sm font-bold"
              style={{ color: 'var(--warning)', fontFamily: 'var(--font-display)' }}
            >
              ¡Empate! Tirando de nuevo...
            </motion.p>
          )}

          {phase === 'reroll-tumble' && (
            <motion.p
              key="reroll-tumble"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="text-sm text-text-muted"
            >
              Desempate...
            </motion.p>
          )}

          {(phase === 'reroll-reveal' || phase === 'reveal') && (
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
                  color: 'var(--accent)',
                }}
              >
                {displayMy} vs {displayOpponent}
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
                  color: 'var(--accent)',
                  textShadow: `0 0 24px var(--dice-glow-win)`,
                }}
              >
                {displayMy} vs {displayOpponent}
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
