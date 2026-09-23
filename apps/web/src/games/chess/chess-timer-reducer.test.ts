import { describe, expect, it } from 'vitest';
import type { TimerAction } from './chess-timer-reducer';
import {
  INITIAL_TIME_MS,
  INITIAL_TIMER_STATE,
  type TimerState,
  timerReducer,
} from './chess-timer-reducer';

describe('chess-timer-reducer', () => {
  it('initial state: both clocks at 60000ms, not timed out', () => {
    expect(INITIAL_TIMER_STATE.whiteMs).toBe(INITIAL_TIME_MS);
    expect(INITIAL_TIMER_STATE.blackMs).toBe(INITIAL_TIME_MS);
    expect(INITIAL_TIMER_STATE.timedOut).toBe(false);
    expect(INITIAL_TIME_MS).toBe(60_000);
  });

  describe('TICK action', () => {
    it('decrements white clock when active=white', () => {
      const next = timerReducer(INITIAL_TIMER_STATE, {
        type: 'TICK',
        delta: 100,
        active: 'white',
        whiteHasMatingMaterial: true,
        blackHasMatingMaterial: true,
      });
      expect(next.whiteMs).toBe(59_900);
      expect(next.blackMs).toBe(60_000);
      expect(next.timedOut).toBe(false);
    });

    it('decrements black clock when active=black', () => {
      const next = timerReducer(INITIAL_TIMER_STATE, {
        type: 'TICK',
        delta: 250,
        active: 'black',
        whiteHasMatingMaterial: true,
        blackHasMatingMaterial: true,
      });
      expect(next.whiteMs).toBe(60_000);
      expect(next.blackMs).toBe(59_750);
    });

    it('clamps clock to 0 (never negative)', () => {
      const lowState: TimerState = { ...INITIAL_TIMER_STATE, whiteMs: 50 };
      const next = timerReducer(lowState, {
        type: 'TICK',
        delta: 100,
        active: 'white',
        whiteHasMatingMaterial: true,
        blackHasMatingMaterial: true,
      });
      expect(next.whiteMs).toBe(0);
    });

    it('on white timeout with opposing mating material → winner=black, timedOut=true', () => {
      const lowState: TimerState = { ...INITIAL_TIMER_STATE, whiteMs: 50 };
      const next = timerReducer(lowState, {
        type: 'TICK',
        delta: 100,
        active: 'white',
        whiteHasMatingMaterial: true,
        blackHasMatingMaterial: true,
      });
      expect(next.whiteMs).toBe(0);
      expect(next.timedOut).toBe(true);
      expect(next.winner).toBe('black');
    });

    it('on white timeout without opposing mating material → winner=null (draw)', () => {
      const lowState: TimerState = { ...INITIAL_TIMER_STATE, whiteMs: 50 };
      const next = timerReducer(lowState, {
        type: 'TICK',
        delta: 100,
        active: 'white',
        whiteHasMatingMaterial: false,
        blackHasMatingMaterial: false,
      });
      expect(next.timedOut).toBe(true);
      expect(next.winner).toBeNull();
    });

    it('on black timeout with opposing mating material → winner=white, timedOut=true', () => {
      const lowState: TimerState = { ...INITIAL_TIMER_STATE, blackMs: 25 };
      const next = timerReducer(lowState, {
        type: 'TICK',
        delta: 100,
        active: 'black',
        whiteHasMatingMaterial: true,
        blackHasMatingMaterial: true,
      });
      expect(next.blackMs).toBe(0);
      expect(next.timedOut).toBe(true);
      expect(next.winner).toBe('white');
    });

    it('TICK is no-op when timedOut=true (frozen state)', () => {
      const frozen: TimerState = {
        whiteMs: 0,
        blackMs: 30_000,
        timedOut: true,
        winner: 'black',
      };
      const next = timerReducer(frozen, {
        type: 'TICK',
        delta: 500,
        active: 'black',
        whiteHasMatingMaterial: true,
        blackHasMatingMaterial: true,
      });
      expect(next).toBe(frozen);
    });

    it('uses snapshot, not closure: mating material decision is action-time-stable', () => {
      // The action carries booleans — no closure. Two dispatches with different
      // snapshots produce different winners deterministically.
      const lowState: TimerState = { ...INITIAL_TIMER_STATE, whiteMs: 50 };
      const a = timerReducer(lowState, {
        type: 'TICK',
        delta: 100,
        active: 'white',
        whiteHasMatingMaterial: true,
        blackHasMatingMaterial: true,
      });
      const b = timerReducer(lowState, {
        type: 'TICK',
        delta: 100,
        active: 'white',
        whiteHasMatingMaterial: true,
        blackHasMatingMaterial: false,
      });
      expect(a.winner).toBe('black');
      expect(b.winner).toBeNull();
    });
  });

  describe('SYNC action', () => {
    it('overrides both clocks atomically', () => {
      const next = timerReducer(INITIAL_TIMER_STATE, {
        type: 'SYNC',
        whiteMs: 30_000,
        blackMs: 45_000,
      });
      expect(next.whiteMs).toBe(30_000);
      expect(next.blackMs).toBe(45_000);
    });

    it('clears timedOut when server contradicts a local timeout (drift recovery)', () => {
      // Server-authoritative recovery: client thought time was up (drift), but
      // the server keeps sending positive times — game is still on, restart.
      const driftedTimeout: TimerState = {
        whiteMs: 0,
        blackMs: 30_000,
        timedOut: true,
        winner: 'black',
      };
      const next = timerReducer(driftedTimeout, {
        type: 'SYNC',
        whiteMs: 1_500,
        blackMs: 28_000,
      });
      expect(next.whiteMs).toBe(1_500);
      expect(next.blackMs).toBe(28_000);
      expect(next.timedOut).toBe(false);
      expect(next.winner).toBeNull();
    });

    it('preserves timedOut when SYNC arrives with a zero clock (server confirms timeout)', () => {
      // If the server SYNCs with one clock at 0, the timeout is real — the
      // game-over message will follow on the WS channel. Don't restart.
      const localTimeout: TimerState = {
        whiteMs: 0,
        blackMs: 30_000,
        timedOut: true,
        winner: 'black',
      };
      const next = timerReducer(localTimeout, {
        type: 'SYNC',
        whiteMs: 0,
        blackMs: 28_000,
      });
      expect(next.timedOut).toBe(true);
      expect(next.winner).toBe('black');
    });

    it('does not flip a non-timedout state to timedout via SYNC', () => {
      // SYNC is for clock values only. Game-over decisions come from
      // chess:game_over (handled in the component, not the reducer).
      const next = timerReducer(INITIAL_TIMER_STATE, {
        type: 'SYNC',
        whiteMs: 0,
        blackMs: 0,
      });
      expect(next.timedOut).toBe(false);
      expect(next.winner).toBeNull();
    });
  });

  it('returns same reference for unknown actions', () => {
    // Invalid action — cast through unknown to exercise the default case.
    const next = timerReducer(INITIAL_TIMER_STATE, {
      type: 'UNKNOWN',
    } as unknown as TimerAction);
    expect(next).toBe(INITIAL_TIMER_STATE);
  });
});
