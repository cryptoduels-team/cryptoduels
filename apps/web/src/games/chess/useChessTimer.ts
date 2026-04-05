import { useState, useEffect, useRef } from 'react';
import type { Chess } from 'chess.js';

/** Starting time per player in milliseconds (1 minute bullet) */
const INITIAL_TIME_MS = 60_000;

/** Clock tick interval in milliseconds */
const CLOCK_TICK_MS = 100;

/**
 * Check if the given color has sufficient material to deliver checkmate.
 * FIDE rule: if your opponent's clock runs out but you cannot checkmate
 * by any legal sequence of moves, the result is a draw (not a win).
 *
 * Insufficient: K alone, K+B, K+N. Sufficient: any Q/R/P, or 2+ minor pieces.
 */
function hasMatingMaterial(game: InstanceType<typeof Chess>, color: 'w' | 'b'): boolean {
  const board = game.board();
  const pieces: string[] = [];

  for (const row of board) {
    for (const sq of row) {
      if (sq && sq.color === color && sq.type !== 'k') {
        pieces.push(sq.type);
      }
    }
  }

  if (pieces.length === 0) return false;
  if (pieces.some((p) => p === 'q' || p === 'r' || p === 'p')) return true;
  if (pieces.length >= 2) return true;
  return false;
}

interface UseChessTimerResult {
  whiteTimeMs: number;
  blackTimeMs: number;
  /** Sync clocks from server-authoritative timestamps (production mode). */
  syncTime: (whiteMs: number, blackMs: number) => void;
}

interface UseChessTimerOptions {
  game: InstanceType<typeof Chess>;
  activeColor: 'white' | 'black' | null;
  gameOver: boolean;
  onTimeout: (winner: 'white' | 'black' | null) => void;
}

/**
 * Manages chess clocks for both players with FIDE timeout rules.
 */
export function useChessTimer({
  game,
  activeColor,
  gameOver,
  onTimeout,
}: UseChessTimerOptions): UseChessTimerResult {
  const [whiteTimeMs, setWhiteTimeMs] = useState(INITIAL_TIME_MS);
  const [blackTimeMs, setBlackTimeMs] = useState(INITIAL_TIME_MS);
  const lastTickRef = useRef<number>(Date.now());

  // Local flag to freeze BOTH clocks the instant either hits 0.
  // In production mode, gameOver stays false until the server confirms
  // (chess:game_over), but we must stop both timers immediately.
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (gameOver || timedOut || activeColor === null) return;

    lastTickRef.current = Date.now();

    const interval = setInterval(() => {
      const now = Date.now();
      const delta = now - lastTickRef.current;
      lastTickRef.current = now;

      if (activeColor === 'white') {
        setWhiteTimeMs((prev) => {
          const next = prev - delta;
          if (next <= 0) {
            const winner = hasMatingMaterial(game, 'b') ? 'black' : null;
            setTimedOut(true);
            onTimeout(winner);
            return 0;
          }
          return next;
        });
      } else {
        setBlackTimeMs((prev) => {
          const next = prev - delta;
          if (next <= 0) {
            const winner = hasMatingMaterial(game, 'w') ? 'white' : null;
            setTimedOut(true);
            onTimeout(winner);
            return 0;
          }
          return next;
        });
      }
    }, CLOCK_TICK_MS);

    return () => clearInterval(interval);
  }, [activeColor, gameOver, timedOut]);

  function syncTime(whiteMs: number, blackMs: number) {
    setWhiteTimeMs(whiteMs);
    setBlackTimeMs(blackMs);
  }

  return { whiteTimeMs, blackTimeMs, syncTime };
}
