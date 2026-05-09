import { describe, expect, it } from 'vitest';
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
        hasMatingMaterial: () => true,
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
        hasMatingMaterial: () => true,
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
        hasMatingMaterial: () => true,
      });
      expect(next.whiteMs).toBe(0);
    });

    it('on white timeout with mating material → winner=black, timedOut=true', () => {
      const lowState: TimerState = { ...INITIAL_TIMER_STATE, whiteMs: 50 };
      const next = timerReducer(lowState, {
        type: 'TICK',
        delta: 100,
        active: 'white',
        hasMatingMaterial: (color) => color === 'b',
      });
      expect(next.whiteMs).toBe(0);
      expect(next.timedOut).toBe(true);
      expect(next.winner).toBe('black');
    });

    it('on white timeout without mating material → winner=null (draw), timedOut=true', () => {
      const lowState: TimerState = { ...INITIAL_TIMER_STATE, whiteMs: 50 };
      const next = timerReducer(lowState, {
        type: 'TICK',
        delta: 100,
        active: 'white',
        hasMatingMaterial: () => false,
      });
      expect(next.timedOut).toBe(true);
      expect(next.winner).toBeNull();
    });

    it('on black timeout with mating material → winner=white, timedOut=true', () => {
      const lowState: TimerState = { ...INITIAL_TIMER_STATE, blackMs: 25 };
      const next = timerReducer(lowState, {
        type: 'TICK',
        delta: 100,
        active: 'black',
        hasMatingMaterial: (color) => color === 'w',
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
        hasMatingMaterial: () => true,
      });
      expect(next).toBe(frozen);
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

    it('preserves timedOut/winner on SYNC (server is authoritative on timeout, not on times)', () => {
      const frozen: TimerState = {
        whiteMs: 0,
        blackMs: 30_000,
        timedOut: true,
        winner: 'black',
      };
      const next = timerReducer(frozen, {
        type: 'SYNC',
        whiteMs: 5_000,
        blackMs: 35_000,
      });
      expect(next.whiteMs).toBe(5_000);
      expect(next.blackMs).toBe(35_000);
      expect(next.timedOut).toBe(true);
      expect(next.winner).toBe('black');
    });
  });

  it('returns same reference for unknown actions', () => {
    // biome-ignore lint/suspicious/noExplicitAny: testing exhaustiveness fallback
    const next = timerReducer(INITIAL_TIMER_STATE, { type: 'UNKNOWN' } as any);
    expect(next).toBe(INITIAL_TIMER_STATE);
  });
});
