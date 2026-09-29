'use client';

import { AnimatePresence, m } from 'motion/react';
import { useState } from 'react';
import { RockPaperScissorsVisual } from '@/games/rock-paper-scissors/RockPaperScissorsVisual';
import type { GameAnimationProps } from '@/games/types';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { StatusText } from './StatusText';

/**
 * Rock-Paper-Scissors duel animation — Framer Motion throughout.
 * Each player gets a randomly assigned element (Piedra/Papel/Tijera).
 * No player choice — the seed determines everything.
 *
 * Normal: suspense(2s) → reveal-player(1.5s) → reveal-opponent(1.5s) → comparison(0.5s) → feedback(0.8s) ≈ 6.3s
 */

export function RockPaperScissorsAnimation({
  result,
  playerAddress,
  onComplete,
}: GameAnimationProps) {
  const [phase, setPhase] = useState<
    'suspense' | 'reveal-player' | 'reveal-opponent' | 'comparison' | 'feedback'
  >('suspense');

  const winnerElement = result.winnerDisplay;
  const loserElement = result.loserDisplay;

  // Map winner/loser to "you" and "opponent" — case-insensitive compare
  // because playerAddress comes from the wallet (EIP-55) and winnerId from
  // the duel state (lowercased). See build-duel-result.ts for the precedent.
  const isPlayerWinner = result.winnerId.toLowerCase() === playerAddress.toLowerCase();
  const myElement = isPlayerWinner ? winnerElement : loserElement;
  const opponentElement = isPlayerWinner ? loserElement : winnerElement;

  // Element index for visual rendering
  const elementIndex = myElement === 'Piedra' ? 0 : myElement === 'Papel' ? 1 : 2;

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

    schedule(() => setPhase('reveal-player'), 2000);
    schedule(() => setPhase('reveal-opponent'), 1500);
    schedule(() => setPhase('comparison'), 1500);
    schedule(() => setPhase('feedback'), 500);
    schedule(() => onComplete(), 800);

    return () => timers.forEach(clearTimeout);
  });

  // --- Phase-derived state ---

  const phaseIndex = [
    'suspense',
    'reveal-player',
    'reveal-opponent',
    'comparison',
    'feedback',
  ].indexOf(phase);

  // Player element is revealed after 'reveal-player' starts
  const isMyRevealed = phaseIndex >= 1;
  // Opponent element is revealed after 'reveal-opponent' starts
  const isOpponentRevealed = phaseIndex >= 2;

  // Show comparison highlights in comparison + feedback phases
  const showComparison = phase === 'comparison' || phase === 'feedback';
  const showFeedback = phase === 'feedback';

  return (
    <section
      data-game-animation
      className="flex flex-col items-center gap-6 motion-reduce:transition-none"
      aria-live="assertive"
      aria-label={
        showComparison
          ? `Resultado: Tú ${myElement} — Oponente ${opponentElement}`
          : 'Resolviendo duelo…'
      }
    >
      {/* Two elements side by side */}
      <div className="relative flex items-center justify-center gap-8 py-12">
        {/* Pulse ring during suspense */}
        <AnimatePresence>
          {phase === 'suspense' && (
            <m.div
              key="pulse-ring"
              className="absolute rounded-full"
              style={{
                width: 300,
                height: 130,
                border: '2px solid var(--accent-border-translucent)',
              }}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: [0.5, 0.15], scale: [1, 1.2] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1, repeat: Infinity, ease: 'easeOut' }}
            />
          )}
        </AnimatePresence>

        {/* Winner glow in feedback */}
        {showFeedback && (
          <m.div
            className="absolute rounded-full pointer-events-none"
            style={{
              width: 340,
              height: 150,
              background:
                'radial-gradient(ellipse, var(--accent-border-translucent) 0%, transparent 70%)',
            }}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1.2 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
          />
        )}

        {/* Your element (left) */}
        <div className="flex flex-col items-center gap-2">
          <RockPaperScissorsVisual
            elementIndex={elementIndex}
            isRevealed={isMyRevealed}
            comparison={showComparison ? (isPlayerWinner ? 'winner' : 'dimmed') : 'idle'}
          />
          <span
            className="text-sm select-none"
            style={{
              fontFamily: 'var(--font-display)',
              color: 'var(--text-secondary)',
            }}
          >
            Tú
          </span>
        </div>

        {/* VS divider */}
        <m.span
          className="text-lg font-bold select-none"
          style={{
            fontFamily: 'var(--font-display)',
            color: 'var(--text-dimmed)',
          }}
          animate={{
            opacity: phase === 'suspense' ? 0.5 : 1,
          }}
          transition={{ duration: 0.3 }}
        >
          vs
        </m.span>

        {/* Opponent element (right) */}
        <div className="flex flex-col items-center gap-2">
          <OpponentElementDisplay
            opponentElement={opponentElement}
            isRevealed={isOpponentRevealed}
            comparison={showComparison ? (isPlayerWinner ? 'dimmed' : 'winner') : 'idle'}
          />
          <span
            className="text-sm select-none"
            style={{
              fontFamily: 'var(--font-display)',
              color: 'var(--text-secondary)',
            }}
          >
            Oponente
          </span>
        </div>
      </div>

      {/* Status text */}
      <StatusText
        phase={phase}
        myDisplay={myElement}
        opponentDisplay={opponentElement}
        isPlayerWinner={isPlayerWinner}
      />
    </section>
  );
}

/**
 * Separate component for the opponent display so the main animation
 * file stays clean. Same visual as RockPaperScissorsVisual but accepts
 * the string element name directly.
 */
function OpponentElementDisplay({
  opponentElement,
  isRevealed,
  comparison,
}: {
  opponentElement: string;
  isRevealed: boolean;
  comparison: 'idle' | 'winner' | 'dimmed';
}) {
  const opIndex = opponentElement === 'Piedra' ? 0 : opponentElement === 'Papel' ? 1 : 2;
  return (
    <RockPaperScissorsVisual
      elementIndex={opIndex}
      isRevealed={isRevealed}
      comparison={comparison}
    />
  );
}
