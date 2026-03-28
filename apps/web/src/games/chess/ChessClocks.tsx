'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { spring } from '@/shared/lib/motion';

interface ChessClocksProps {
  whiteTimeMs: number;
  blackTimeMs: number;
  /** Which clock is ticking. null = game not started or game over. */
  activeColor: 'white' | 'black' | null;
  /** The player's assigned color — their clock renders on the left. */
  playerColor: 'white' | 'black';
}

/**
 * Format milliseconds into a readable clock string.
 *
 * - >= 10s:  "1:00", "0:42"
 * - < 10s:   "0:09.3" (shows tenths for urgency)
 */
function formatTime(ms: number): string {
  const totalSeconds = Math.max(0, ms) / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);

  if (totalSeconds < 10) {
    const tenths = Math.floor((totalSeconds % 1) * 10);
    return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths}`;
  }

  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Dual countdown clocks for bullet chess.
 *
 * - Player's clock on the left, opponent on the right
 * - Active clock has accent border; inactive is dimmed
 * - Warning state (<10s): text turns warning color
 * - Danger state (<5s): text turns danger color with subtle pulse
 * - 100ms tick interval for smooth countdown display
 */
export function ChessClocks({
  whiteTimeMs,
  blackTimeMs,
  activeColor,
  playerColor,
}: ChessClocksProps) {
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Force re-render every 100ms while a clock is active
  const [, forceUpdate] = useForceUpdate();

  useEffect(() => {
    if (activeColor === null) {
      if (tickRef.current) clearInterval(tickRef.current);
      return;
    }

    tickRef.current = setInterval(forceUpdate, 100);
    return () => {
      if (tickRef.current) clearInterval(tickRef.current);
    };
  }, [activeColor, forceUpdate]);

  const opponentColor = playerColor === 'white' ? 'black' : 'white';
  const playerTime = playerColor === 'white' ? whiteTimeMs : blackTimeMs;
  const opponentTime = opponentColor === 'white' ? whiteTimeMs : blackTimeMs;

  return (
    <div className="flex items-center gap-4 w-full max-w-[440px]" aria-label="Relojes de ajedrez">
      <ClockFace
        label="Tu reloj"
        timeMs={playerTime}
        isActive={activeColor === playerColor}
      />
      <ClockFace
        label="Oponente"
        timeMs={opponentTime}
        isActive={activeColor === opponentColor}
      />
    </div>
  );
}

/* -------------------------------- Internal -------------------------------- */

function ClockFace({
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

  return (
    <motion.div
      animate={{ scale: isActive ? 1.02 : 1 }}
      transition={spring.interactive}
      className={`flex-1 rounded-lg border-2 px-3 py-2 text-center transition-all duration-200 ${borderClass}`}
      aria-label={`${label}: ${formatTime(timeMs)}`}
      aria-live={isActive ? 'polite' : 'off'}
    >
      <span className="text-[10px] uppercase tracking-widest text-text-dimmed">
        {label}
      </span>
      <motion.p
        animate={isDanger && isActive ? { opacity: [1, 0.5, 1] } : { opacity: 1 }}
        transition={isDanger && isActive ? { duration: 1, repeat: Infinity } : { duration: 0.2 }}
        className={`font-mono text-2xl font-bold tabular-nums ${colorClass}`}
      >
        {formatTime(timeMs)}
      </motion.p>
    </motion.div>
  );
}

/**
 * Minimal force-update hook. Returns a stable dispatch function
 * that triggers a re-render when called.
 */
function useForceUpdate(): [number, () => void] {
  const [tick, setTick] = useState(0);
  const update = useCallback(() => setTick((t) => t + 1), []);
  return [tick, update];
}

