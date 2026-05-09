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
      hasMatingMaterial: (color: 'w' | 'b') => boolean;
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
        const opposingColor = action.active === 'white' ? 'b' : 'w';
        const winnerColor = action.active === 'white' ? 'black' : 'white';
        const winner = action.hasMatingMaterial(opposingColor) ? winnerColor : null;
        return action.active === 'white'
          ? { whiteMs: 0, blackMs: state.blackMs, timedOut: true, winner }
          : { whiteMs: state.whiteMs, blackMs: 0, timedOut: true, winner };
      }

      return action.active === 'white'
        ? { ...state, whiteMs: next }
        : { ...state, blackMs: next };
    }
    case 'SYNC':
      return { ...state, whiteMs: action.whiteMs, blackMs: action.blackMs };
    default:
      return state;
  }
}
