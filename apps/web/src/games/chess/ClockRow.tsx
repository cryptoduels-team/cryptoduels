'use client';

import { motion } from 'framer-motion';
import { spring } from '@/shared/lib/motion';

/**
 * Compact single-clock row used in the game layout.
 * Full dual-clock component (ChessClocks) is available for other contexts.
 */
export function ClockRow({
  label,
  timeMs,
  isActive,
}: {
  label: string;
  timeMs: number;
  isActive: boolean;
}) {
  const isWarning = timeMs < 10_000 && timeMs > 5_000;
  const isDanger = timeMs <= 5_000;

  const colorClass = isDanger
    ? 'text-danger'
    : isWarning
      ? 'text-warning'
      : 'text-text-primary';

  const borderClass = isActive
    ? 'border-accent'
    : 'border-border-default opacity-50';

  const totalSeconds = Math.max(0, timeMs) / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const tenths = Math.floor((totalSeconds % 1) * 10);

  const display =
    totalSeconds < 10
      ? `${minutes}:${String(seconds).padStart(2, '0')}.${tenths}`
      : `${minutes}:${String(seconds).padStart(2, '0')}`;

  return (
    <motion.div
      animate={{ scale: isActive ? 1.02 : 1 }}
      transition={spring.gentle}
      className={`flex items-center justify-between rounded-lg border px-3 py-1.5 transition-all duration-200 ${borderClass}`}
      aria-label={`${label}: ${display}`}
    >
      <span className="text-[10px] uppercase tracking-widest text-text-dimmed">
        {label}
      </span>
      {/* Intentional tween (not spring): spring with repeatType:"mirror" produces
         irregular timing on infinite loops, which is undesirable for a steady
         clock warning blink. Tween guarantees uniform 1s cadence. */}
      <motion.span
        animate={isDanger && isActive ? { opacity: [1, 0.5, 1] } : { opacity: 1 }}
        transition={isDanger && isActive ? { duration: 1, repeat: Infinity } : spring.gentle}
        className={`font-mono text-lg font-bold tabular-nums ${colorClass}`}
      >
        {display}
      </motion.span>
    </motion.div>
  );
}
