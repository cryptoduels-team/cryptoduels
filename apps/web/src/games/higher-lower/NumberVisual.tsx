'use client';

import { m } from 'motion/react';
import { useEffect, useState } from 'react';
import { spring } from '@/shared/lib/motion';
import { motionDurationS } from '@/shared/lib/motion-tokens';
import { cryptoRandomInt } from '@/shared/lib/random';

/**
 * Tri-state for post-reveal comparison rendering. Replaces the previous
 * `{ isWinner: bool, isDimmed: bool }` flag pair which let `{true,true}` be
 * representable (illegal state) and produced colliding animations (winner
 * glow on a 50%-opacity surface). Callers in `HigherLowerAnimation` always
 * derived these from the same gate + a boolean and its negation; this type
 * collapses that invariant into the surface API.
 */
type ComparisonState = 'idle' | 'winner' | 'dimmed';

interface NumberVisualProps {
  /** Number to display (1-100). */
  value: number;
  /** false = scrambling "??", true = spring-reveal final value. */
  isRevealed: boolean;
  /** Comparison state when results are revealed. Defaults to `'idle'`. */
  comparison?: ComparisonState;
}

const SCRAMBLE_INTERVAL_MS = 50;

/**
 * Slot-machine number display with scramble → reveal transition.
 *
 * When NOT revealed, rapidly cycles random 1-100 numbers (50ms interval).
 * On reveal, springs to the final value with a bouncy scale-in.
 *
 * `displayValue` is derived during render: revealed branch reads `value`
 * directly (no cascading setState in effect); scramble branch reads the
 * internal `scrambledValue` driven by the 50ms interval. The effect only
 * manages the interval lifecycle.
 *
 * Platform tokens only — zero hex literals.
 */
export function NumberVisual({ value, isRevealed, comparison = 'idle' }: NumberVisualProps) {
  const isWinner = comparison === 'winner';
  const isDimmed = comparison === 'dimmed';
  const [scrambledValue, setScrambledValue] = useState(0);

  useEffect(() => {
    if (isRevealed) return;

    // Scramble: cosmetic display — crypto-safe random per project convention
    const interval = setInterval(() => {
      setScrambledValue(cryptoRandomInt(100) + 1);
    }, SCRAMBLE_INTERVAL_MS);

    return () => {
      clearInterval(interval);
    };
  }, [isRevealed]);

  // Derived during render — revealed branch never enters effect setState path
  const displayValue = isRevealed ? value : scrambledValue;

  // Format: always 2 chars wide for visual stability
  const formatted = String(displayValue).padStart(2, ' ');

  return (
    <m.div
      aria-hidden="true"
      className="relative flex items-center justify-center rounded-2xl select-none"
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
      {/* Number text */}
      <m.span
        className="text-5xl md:text-6xl font-bold font-mono"
        style={{
          color: isWinner ? 'var(--accent)' : 'var(--foreground)',
          textShadow: isWinner ? '0 0 20px var(--accent-border-translucent)' : 'none',
        }}
        key={isRevealed ? 'revealed' : 'scrambling'}
        initial={isRevealed ? { scale: 1.3, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={isRevealed ? spring.bouncy : { duration: 0 }}
      >
        {formatted}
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
