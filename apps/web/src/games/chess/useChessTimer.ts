import type { Chess } from 'chess.js';
import { useEffect, useReducer, useRef } from 'react';
import { INITIAL_TIMER_STATE, timerReducer } from '@/games/chess/chess-timer-reducer';
import { hasMatingMaterial } from '@/games/chess/mating-material';

const CLOCK_TICK_MS = 100;

interface UseChessTimerResult {
  whiteTimeMs: number;
  blackTimeMs: number;
  syncTime: (whiteMs: number, blackMs: number) => void;
}

interface UseChessTimerOptions {
  game: InstanceType<typeof Chess>;
  activeColor: 'white' | 'black' | null;
  gameOver: boolean;
  onTimeout: (winner: 'white' | 'black' | null) => void;
}

export function useChessTimer({
  game,
  activeColor,
  gameOver,
  onTimeout,
}: UseChessTimerOptions): UseChessTimerResult {
  const [state, dispatch] = useReducer(timerReducer, INITIAL_TIMER_STATE);
  // react-doctor-disable-next-line react-hooks-js/purity -- Date.now() initialises a useRef tick-anchor once on mount (no re-render); consumed in the interval effect
  const lastTickRef = useRef<number>(Date.now());
  const onTimeoutRef = useRef(onTimeout);

  useEffect(() => {
    onTimeoutRef.current = onTimeout;
  }, [onTimeout]);

  // The reducer drives state.timedOut; this effect is the canonical bridge
  // from "reducer-state transition" to "fire prop callback". It is NOT a
  // simulated event handler — there is no element to attach the listener to.
  // react-doctor-disable-next-line no-effect-event-handler, react-doctor/no-effect-event-handler
  useEffect(() => {
    if (state.timedOut) onTimeoutRef.current(state.winner);
  }, [state.timedOut, state.winner]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: game is a mutable chess.js instance read inside the tick (hasMatingMaterial check); listing it would restart the interval on every move.
  useEffect(() => {
    if (gameOver || state.timedOut || activeColor === null) return;

    lastTickRef.current = Date.now();

    const interval = setInterval(() => {
      const now = Date.now();
      const delta = now - lastTickRef.current;
      lastTickRef.current = now;

      // Snapshot board state at dispatch time. The reducer is queued and may
      // run after a board mutation (opponent move, rollback) — capturing here
      // prevents a TOCTOU race that could swing the timeout result.
      dispatch({
        type: 'TICK',
        delta,
        active: activeColor,
        whiteHasMatingMaterial: hasMatingMaterial(game, 'w'),
        blackHasMatingMaterial: hasMatingMaterial(game, 'b'),
      });
    }, CLOCK_TICK_MS);

    return () => clearInterval(interval);
  }, [activeColor, gameOver, state.timedOut]);

  function syncTime(whiteMs: number, blackMs: number) {
    dispatch({ type: 'SYNC', whiteMs, blackMs });
  }

  return { whiteTimeMs: state.whiteMs, blackTimeMs: state.blackMs, syncTime };
}
