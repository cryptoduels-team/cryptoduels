'use client';

import { m } from 'motion/react';
import { useEffect, useState } from 'react';
import { spring } from '@/shared/lib/motion';
import { motionDurationS } from '@/shared/lib/motion-tokens';
import { cryptoRandomInt } from '@/shared/lib/random';

/**
 * Tri-state for post-reveal comparison rendering. Same invariant as NumberVisual.
 */
type ComparisonState = 'idle' | 'winner' | 'dimmed';

interface RockPaperScissorsVisualProps {
  /** Element index: 0=Piedra, 1=Papel, 2=Tijera. */
  elementIndex: number;
  /** false = scrambling "???", true = reveal final element. */
  isRevealed: boolean;
  /** Comparison state when results are revealed. Defaults to `'idle'`. */
  comparison?: ComparisonState;
}

const ELEMENTS = ['Piedra', 'Papel', 'Tijera'] as const;
const SCRAMBLE_INTERVAL_MS = 50;

/**
 * Rock-Paper-Scissors element display with scramble → reveal transition.
 *
 * When NOT revealed, rapidly cycles random element names (50ms interval).
 * On reveal, springs to the final value with a bouncy scale-in.
 *
 * Platform tokens only — zero hex literals.
 */
export function RockPaperScissorsVisual({
  elementIndex,
  isRevealed,
  comparison = 'idle',
}: RockPaperScissorsVisualProps) {
  const isWinner = comparison === 'winner';
  const isDimmed = comparison === 'dimmed';
  const [scrambledIndex, setScrambledIndex] = useState(0);

  useEffect(() => {
    if (isRevealed) return;

    const interval = setInterval(() => {
      setScrambledIndex(cryptoRandomInt(3));
    }, SCRAMBLE_INTERVAL_MS);

    return () => {
      clearInterval(interval);
    };
  }, [isRevealed]);

  const displayIndex = isRevealed ? elementIndex : scrambledIndex;
  const displayName = ELEMENTS[displayIndex];

  // Emoji for each element
  const emoji = displayIndex === 0 ? '🪨' : displayIndex === 1 ? '📄' : '✂️';

  return (
    <m.div
      aria-hidden="true"
      className="relative flex flex-col items-center justify-center rounded-2xl select-none"
      style={{
        width: 120,
        height: 100,
        background: 'var(--surface-elevated)',
        boxShadow: isWinner
          ? '0 0 32px var(--accent-border-translucent), var(--shadow-md)'
          : 'var(--shadow-md)',
        border: '1px solid var(--border-subtle)',
      }}
      animate={{
        scale: isWinner ? 1.1 : isDimmed ? 0.95 : 1,
        opacity: isDimmed ? 0.5 : 1,
      }}
      transition={spring.bouncy}
    >
      {/* Element text */}
      <m.span
        className="text-2xl font-bold"
        style={{
          color: isWinner ? 'var(--accent)' : 'var(--foreground)',
          textShadow: isWinner ? '0 0 20px var(--accent-border-translucent)' : 'none',
        }}
        key={isRevealed ? `revealed-${elementIndex}` : `scrambling-${scrambledIndex}`}
        initial={isRevealed ? { scale: 1.3, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={isRevealed ? spring.bouncy : { duration: 0 }}
      >
        {emoji} {displayName}
      </m.span>

      {/* Subtle scramble indicator when not revealed */}
      {!isRevealed && (
        <m.div
          className="absolute inset-0 rounded-2xl pointer-events-none"
          style={{
            border: '1px solid var(--accent-border-translucent)',
          }}
          animate={{ opacity: [0.3, 0.6, 0.3] }}
          transition={{ duration: motionDurationS.loop, repeat: Infinity, ease: 'linear' }}
        />
      )}
    </m.div>
  );
}
