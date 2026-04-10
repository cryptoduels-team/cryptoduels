'use client';

import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { spring } from '@/shared/lib/motion';
import { cryptoRandomInt } from '@/shared/lib/random';

interface NumberVisualProps {
  /** Number to display (1-100). */
  value: number;
  /** false = scrambling "??", true = spring-reveal final value. */
  isRevealed: boolean;
  /** Winner highlight: scale up + accent glow. */
  isWinner?: boolean;
  /** Loser dim: opacity 0.5. */
  isDimmed?: boolean;
}

/**
 * Slot-machine number display with scramble → reveal transition.
 *
 * When NOT revealed, rapidly cycles random 1-100 numbers (50ms interval).
 * On reveal, springs to the final value with a bouncy scale-in.
 *
 * Platform tokens only — zero hex literals.
 */
export function NumberVisual({
  value,
  isRevealed,
  isWinner = false,
  isDimmed = false,
}: NumberVisualProps) {
  const [displayValue, setDisplayValue] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    // Always clear existing interval first (prevents leak on rapid re-renders)
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    if (!isRevealed) {
      // Scramble: cosmetic display — crypto-safe random per project convention
      intervalRef.current = setInterval(() => {
        setDisplayValue(cryptoRandomInt(100) + 1);
      }, 50);
    } else {
      setDisplayValue(value);
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isRevealed, value]);

  // Format: always 2 chars wide for visual stability
  const formatted = String(displayValue).padStart(2, '\u2007');

  return (
    <motion.div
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
      <motion.span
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
      </motion.span>

      {/* Subtle scramble indicator when not revealed */}
      {!isRevealed && (
        <motion.div
          className="absolute inset-0 rounded-2xl pointer-events-none"
          style={{
            border: '1px solid var(--accent-border-translucent)',
          }}
          animate={{ opacity: [0.3, 0.6, 0.3] }}
          transition={{ duration: 1.2, repeat: Infinity }}
        />
      )}
    </motion.div>
  );
}
