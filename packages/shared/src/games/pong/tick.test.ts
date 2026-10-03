/**
 * advancePongTick — shared tick tests. The worker (step.ts) and the client
 * (usePongGameLoop) both execute this function; these tests pin the shared
 * simulation contract that step.test.ts / usePongGameLoop.test.tsx inherit.
 */

import { describe, expect, it } from 'vitest';
import type { BallState } from './physics.js';
import { advancePongTick } from './tick.js';

const TICK_MS = 1000 / 60;
const rng = () => 0.5; // straight serve (angle variance 0)

/** Sudden-death state: clock out, tied score, ball mid-field. */
function makeSdState(opts?: {
  ball?: BallState;
  score?: { p1: number; p2: number };
  suddenDeathMs?: number;
}) {
  return {
    ball: opts?.ball ?? { x: 400, y: 250, vx: 300, vy: 0, speed: 300 },
    p1Y: 250,
    p2Y: 250,
    score: { ...(opts?.score ?? { p1: 2, p2: 2 }) },
    serving: false,
    timeRemainingMs: 0,
    suddenDeathMs: opts?.suddenDeathMs ?? 5_000,
  };
}

describe('advancePongTick — sudden death (golden goal)', () => {
  it('PP.GG.1 — a goal during sudden death ends the game immediately (next goal wins)', () => {
    const state = makeSdState({ ball: { x: 796, y: 250, vx: 300, vy: 0, speed: 300 } });
    const result = advancePongTick(state, TICK_MS, rng);
    expect(result.scored).toBe('p1');
    expect(result.ended).toEqual({ winner: 'p1', reason: 'golden_goal' });
    expect(state.score).toEqual({ p1: 3, p2: 2 });
    // Re-serve toward the scored-on player happened before the end fired.
    expect(state.serving).toBe(true);
    expect(state.ball.x).toBe(400);
  });

  it('PP.GG.2 — a sudden-death goal reaching POINTS_TO_WIN is a regulation win (points)', () => {
    const state = makeSdState({
      score: { p1: 4, p2: 4 },
      ball: { x: 796, y: 250, vx: 300, vy: 0, speed: 300 },
    });
    const result = advancePongTick(state, TICK_MS, rng);
    // The first-to-N win check runs BEFORE the golden-goal check.
    expect(result.ended).toEqual({ winner: 'p1', reason: 'points' });
    expect(state.score).toEqual({ p1: 5, p2: 4 });
  });

  it('PP.GG.3 — a normal-play goal below POINTS_TO_WIN does not end the game', () => {
    const state = {
      ball: { x: 796, y: 250, vx: 300, vy: 0, speed: 300 } as BallState,
      p1Y: 250,
      p2Y: 250,
      score: { p1: 0, p2: 0 },
      serving: false,
      timeRemainingMs: 30_000,
      suddenDeathMs: 0,
    };
    const result = advancePongTick(state, TICK_MS, rng);
    expect(result.scored).toBe('p1');
    expect(result.ended).toBeNull();
    expect(state.serving).toBe(true);
  });
});
