export const INITIAL_TIME_MS = 60_000;

export interface TimerState {
  whiteMs: number;
  blackMs: number;
  timedOut: boolean;
  winner: 'white' | 'black' | null;
}

export type TimerAction =
  | {
      type: 'TICK';
      delta: number;
      active: 'white' | 'black';
      // Snapshot taken at dispatch site — chess.js is mutable and may be
      // modified (opponent move, rollback) between dispatch and reducer
      // execution. Resolving lazily inside the reducer would silently swing
      // the timeout result if the board mutates in flight.
      whiteHasMatingMaterial: boolean;
      blackHasMatingMaterial: boolean;
    }
  | { type: 'SYNC'; whiteMs: number; blackMs: number };

export const INITIAL_TIMER_STATE: TimerState = {
  whiteMs: INITIAL_TIME_MS,
  blackMs: INITIAL_TIME_MS,
  timedOut: false,
  winner: null,
};

export function timerReducer(state: TimerState, action: TimerAction): TimerState {
  switch (action.type) {
    case 'TICK': {
      if (state.timedOut) return state;

      const currentMs = action.active === 'white' ? state.whiteMs : state.blackMs;
      const next = currentMs - action.delta;

      if (next <= 0) {
        const opposingHasMaterial =
          action.active === 'white'
            ? action.blackHasMatingMaterial
            : action.whiteHasMatingMaterial;
        const winnerColor = action.active === 'white' ? 'black' : 'white';
        const winner = opposingHasMaterial ? winnerColor : null;
        return action.active === 'white'
          ? { whiteMs: 0, blackMs: state.blackMs, timedOut: true, winner }
          : { whiteMs: state.whiteMs, blackMs: 0, timedOut: true, winner };
      }

      return action.active === 'white'
        ? { ...state, whiteMs: next }
        : { ...state, blackMs: next };
    }
    case 'SYNC': {
      // Server is the single source of truth. If it sends times > 0 while we
      // believed the game had timed out (client clock drift), the server is
      // contradicting our local timeout — clear it so the interval restarts.
      // If the server confirms the timeout, it sends chess:game_over (which
      // sets gameOver=true upstream); that path runs through the component.
      const serverContradictsTimeout =
        state.timedOut && action.whiteMs > 0 && action.blackMs > 0;
      return serverContradictsTimeout
        ? { whiteMs: action.whiteMs, blackMs: action.blackMs, timedOut: false, winner: null }
        : { ...state, whiteMs: action.whiteMs, blackMs: action.blackMs };
    }
    default:
      return state;
  }
}
