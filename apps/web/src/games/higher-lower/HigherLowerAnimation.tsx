'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { NumberVisual } from '@/games/higher-lower/NumberVisual';
import type { GameAnimationProps } from '@/games/types';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { spring } from '@/shared/lib/motion';

/**
 * Higher/Lower duel animation — Framer Motion throughout (no CSS 3D needed).
 * Each player draws a number 1-100. Higher number wins.
 * Tie flow includes a dramatic re-roll sequence.
 *
 * Normal: suspense(2s) → reveal-player(1.5s) → reveal-opponent(1.5s) → comparison(0.5s) → feedback(0.8s) ≈ 6.3s
 * Tie:    + tied-reveal(1s) → tie-text(0.5s) → reroll-scramble(1.5s) → reroll-reveal(1s) ≈ 9.8s
 */

type HLPhase =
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

function StatusText({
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
          <motion.p
            key="suspense"
            {...slideIn}
            transition={{ duration: 0.25 }}
            className="text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            Resolviendo en cadena...
          </motion.p>
        )}
        {phase === 'reveal-player' && (
          <motion.p
            key="reveal-player"
            {...slideIn}
            transition={{ duration: 0.2 }}
            className="text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            Tu número...
          </motion.p>
        )}
        {phase === 'reveal-opponent' && (
          <motion.p
            key="reveal-opponent"
            {...slideIn}
            transition={{ duration: 0.2 }}
            className="text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            Número del oponente...
          </motion.p>
        )}
        {phase === 'tied-reveal' && (
          <motion.div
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
            ¡Empate! Sacando de nuevo...
          </motion.p>
        )}
        {phase === 'reroll-scramble' && (
          <motion.p
            key="reroll-scramble"
            {...slideIn}
            transition={{ duration: 0.2 }}
            className="text-sm"
            style={{ color: 'var(--text-muted)' }}
          >
            Desempate...
          </motion.p>
        )}
        {(phase === 'reroll-reveal' || phase === 'comparison') && (
          <motion.div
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
                ...displayStyle('var(--accent)'),
                textShadow: '0 0 24px var(--accent-border-translucent)',
              }}
            >
              {myDisplay} vs {opponentDisplay}
            </span>
            <motion.span
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.25 }}
              className="text-xs tracking-widest uppercase"
              style={{ color: 'var(--text-muted)' }}
            >
              {isPlayerWinner ? '¡Has ganado el duelo!' : 'Has perdido el duelo'}
            </motion.span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function HigherLowerAnimation({ result, playerAddress, onComplete }: GameAnimationProps) {
  const [phase, setPhase] = useState<HLPhase>('suspense');

  // Parse display values (resolver guarantees "1"-"100" strings)
  const rawWinner = Number(result.winnerDisplay);
  const rawLoser = Number(result.loserDisplay);
  if (rawWinner < 1 || rawWinner > 100 || !Number.isFinite(rawWinner)) {
    console.error(
      JSON.stringify({
        action: 'HigherLowerAnimation',
        error: 'invalid_winner_display',
        raw: result.winnerDisplay,
      }),
    );
  }
  if (rawLoser < 1 || rawLoser > 100 || !Number.isFinite(rawLoser)) {
    console.error(
      JSON.stringify({
        action: 'HigherLowerAnimation',
        error: 'invalid_loser_display',
        raw: result.loserDisplay,
      }),
    );
  }
  const winnerValue = rawWinner >= 1 && rawWinner <= 100 ? rawWinner : 50;
  const loserValue = rawLoser >= 1 && rawLoser <= 100 ? rawLoser : 25;

  // Map winner/loser to "you" and "opponent"
  const isPlayerWinner = result.winnerId === playerAddress;
  const myValue = isPlayerWinner ? winnerValue : loserValue;
  const opponentValue = isPlayerWinner ? loserValue : winnerValue;
  const isTie = result.isTie;

  // Tied value (both players got the same number in the initial draw)
  const tiedValue = winnerValue; // Safe in both paths — only used in tie phases

  // Visual-only: the real tiebreaker is a 50/50 from seed bits, not a number comparison.
  // These values create drama but have no bearing on the actual result.
  const REROLL_WINNER = 99;
  const REROLL_LOSER = 1;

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
      // Tie flow
      schedule(() => setPhase('reveal-player'), 2000);
      schedule(() => setPhase('reveal-opponent'), 1500);
      schedule(() => setPhase('tied-reveal'), 1000);
      schedule(() => setPhase('tie-text'), 1000);
      schedule(() => setPhase('reroll-scramble'), 500);
      schedule(() => setPhase('reroll-reveal'), 1500);
      schedule(() => setPhase('comparison'), 1000);
      schedule(() => setPhase('feedback'), 500);
      schedule(() => onComplete(), 800);
    } else {
      // Normal flow
      schedule(() => setPhase('reveal-player'), 2000);
      schedule(() => setPhase('reveal-opponent'), 1500);
      schedule(() => setPhase('comparison'), 1500);
      schedule(() => setPhase('feedback'), 500);
      schedule(() => onComplete(), 800);
    }

    return () => timers.forEach(clearTimeout);
  });

  // --- Phase-derived state ---

  const phaseIndex = [
    'suspense',
    'reveal-player',
    'reveal-opponent',
    'tied-reveal',
    'tie-text',
    'reroll-scramble',
    'reroll-reveal',
    'comparison',
    'feedback',
  ].indexOf(phase);

  // Player number is revealed after 'reveal-player' starts
  const isMyRevealed = phaseIndex >= 1 && phase !== 'reroll-scramble';
  // Opponent number is revealed after 'reveal-opponent' starts
  const isOpponentRevealed = phaseIndex >= 2 && phase !== 'reroll-scramble';

  // In reroll-scramble, both go back to scrambling
  const isRerollScramble = phase === 'reroll-scramble';

  // Show comparison highlights in comparison + feedback phases
  const showComparison = phase === 'comparison' || phase === 'feedback';
  const showFeedback = phase === 'feedback';

  // Determine what values to show based on current phase
  const getMyDisplayValue = (): number => {
    if (phase === 'tied-reveal' || phase === 'tie-text') return tiedValue;
    if (phase === 'reroll-reveal' || showComparison) {
      if (!isTie) return myValue;
      return isPlayerWinner ? REROLL_WINNER : REROLL_LOSER;
    }
    return myValue;
  };

  const getOpponentDisplayValue = (): number => {
    if (phase === 'tied-reveal' || phase === 'tie-text') return tiedValue;
    if (phase === 'reroll-reveal' || showComparison) {
      if (!isTie) return opponentValue;
      return isPlayerWinner ? REROLL_LOSER : REROLL_WINNER;
    }
    return opponentValue;
  };

  const myDisplay = getMyDisplayValue();
  const opponentDisplay = getOpponentDisplayValue();

  // For aria label
  const displayMyFinal = showComparison
    ? isTie
      ? isPlayerWinner
        ? REROLL_WINNER
        : REROLL_LOSER
      : myValue
    : myDisplay;
  const displayOpponentFinal = showComparison
    ? isTie
      ? isPlayerWinner
        ? REROLL_LOSER
        : REROLL_WINNER
      : opponentValue
    : opponentDisplay;

  return (
    <section
      data-game-animation
      className="flex flex-col items-center gap-6"
      aria-live="assertive"
      aria-label={
        showComparison
          ? `Resultado: Tú ${displayMyFinal} — Oponente ${displayOpponentFinal}`
          : 'Resolviendo duelo...'
      }
    >
      {/* Two numbers side by side */}
      <div className="relative flex items-center justify-center gap-8 py-12">
        {/* Pulse ring during suspense */}
        <AnimatePresence>
          {phase === 'suspense' && (
            <motion.div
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
          <motion.div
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

        {/* Your number (left) */}
        <div className="flex flex-col items-center gap-2">
          <NumberVisual
            value={myDisplay}
            isRevealed={isRerollScramble ? false : isMyRevealed}
            isWinner={showComparison && isPlayerWinner}
            isDimmed={showComparison && !isPlayerWinner}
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
        <motion.span
          className="text-lg font-bold select-none"
          style={{
            fontFamily: 'var(--font-display)',
            color: 'var(--text-dimmed)',
          }}
          animate={{
            opacity: phase === 'suspense' || isRerollScramble ? 0.5 : 1,
          }}
          transition={{ duration: 0.3 }}
        >
          vs
        </motion.span>

        {/* Opponent number (right) */}
        <div className="flex flex-col items-center gap-2">
          <NumberVisual
            value={opponentDisplay}
            isRevealed={isRerollScramble ? false : isOpponentRevealed}
            isWinner={showComparison && !isPlayerWinner}
            isDimmed={showComparison && isPlayerWinner}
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
        myDisplay={displayMyFinal}
        opponentDisplay={displayOpponentFinal}
        isPlayerWinner={isPlayerWinner}
        tiedValue={tiedValue}
      />
    </section>
  );
}
