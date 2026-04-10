import type { Chess } from 'chess.js';
import { useEffect, useRef, useState } from 'react';
import { hasMatingMaterial } from './mating-material';

/** Starting time per player in milliseconds (1 minute bullet) */
const INITIAL_TIME_MS = 60_000;

/** Clock tick interval in milliseconds */
const CLOCK_TICK_MS = 100;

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

  // biome-ignore lint/correctness/useExhaustiveDependencies: game is a mutable chess.js instance used only for hasMatingMaterial check at timeout — adding it would restart the timer on every move. onTimeout is a render-scoped callback; adding it would reset the clock interval unnecessarily.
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
