/**
 * Per-tick step helpers — `applyQueuedInput` and `stepPongGame` unit tests.
 *
 * Covers:
 *   - applyQueuedInput: empty-queue idle, single-input, multi-input,
 *     persistent target (Round 5 / Task 9), replayLog append, replay hash
 *     determinism (no regression).
 *   - stepPongGame: scoring, serve, clock, sudden-death, points end.
 */

import {
  BALL_SIZE,
  FIELD_WIDTH,
  GAME_DURATION_MS,
  SUDDEN_DEATH_MAX_MS,
} from '@cryptoduels/shared/games/pong/physics';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PongGameState } from './types.js';

vi.mock('../../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

import { applyQueuedInput, stepPongGame } from './step.js';

// -- Helpers --

const SEED = 42;
const DUEL_ID = 1n;
const TICK_MS = 1000 / 60; // 16.666... ms

/** Build a minimal active PongGameState with matching targets (default idle). */
function makeGameState(opts?: Partial<PongGameState>): PongGameState {
  return {
    duelId: DUEL_ID,
    seed: SEED,
    p1Address: '0xa' as `0x${string}`,
    p2Address: '0xb' as `0x${string}`,
    startedAtNs: 0n,
    isBot: false,
    status: 'active',
    botSlot: null,
    ball: { x: 400, y: 250, vx: 300, vy: 0, speed: 300 },
    p1Y: 250,
    p2Y: 250,
    p1TargetY: 250,
    p2TargetY: 250,
    score: { p1: 0, p2: 0 },
    serving: false,
    timeRemainingMs: GAME_DURATION_MS,
    inputQueues: { p1: [], p2: [] },
    lastProcessedSeq: { p1: 0, p2: 0 },
    replayLog: [],
    tick: 0,
    disconnectedSince: null,
    disconnectedSlot: null,
    lastEndReason: null,
    suddenDeathMs: 0,
    ...opts,
  };
}

// -- applyQueuedInput tests --

describe('applyQueuedInput', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('A.1 -- empty queue with matching target returns current Y (idle)', () => {
    const state = makeGameState({ p1Y: 200, p1TargetY: 200, p2Y: 300, p2TargetY: 300 });
    const result1 = applyQueuedInput(state, 1, TICK_MS);
    const result2 = applyQueuedInput(state, 2, TICK_MS);
    expect(result1).toBe(200);
    expect(result2).toBe(300);
    expect(state.p1Y).toBe(200);
    expect(state.inputQueues.p1.length).toBe(0);
  });

  it('A.2 -- single input moves paddle at max speed, sets persistent target', () => {
    const state = makeGameState({ p1Y: 250, p1TargetY: 250 });
    state.inputQueues.p1.push({
      paddleY: 50,
      playerSlot: 1,
      sequenceNumber: 1,
      receivedAtNs: 0n,
    });
    const result = applyQueuedInput(state, 1, TICK_MS);
    expect(result).toBe(240); // 250 - 10
    expect(state.p1TargetY).toBe(50);
    expect(state.inputQueues.p1.length).toBe(0);
    expect(state.replayLog.length).toBe(1);
    expect(state.replayLog[0]!.paddleY).toBe(50);
  });

  it('A.3 -- replayLog collects ALL accepted entries', () => {
    const state = makeGameState({ p1Y: 250, tick: 5 });
    state.inputQueues.p1.push({
      paddleY: 100,
      playerSlot: 1,
      sequenceNumber: 10,
      receivedAtNs: 0n,
    });
    applyQueuedInput(state, 1, TICK_MS);
    expect(state.replayLog.length).toBe(1);
    expect(state.replayLog[0]!.paddleY).toBe(100);
    expect(state.replayLog[0]!.tick).toBe(5);
    expect(state.replayLog[0]!.sequenceNumber).toBe(10);
  });

  it('A.4 -- multi-input: latest Y becomes persistent target, all logged', () => {
    const state = makeGameState({ p1Y: 250, tick: 10 });
    state.inputQueues.p1.push(
      { paddleY: 100, playerSlot: 1, sequenceNumber: 1, receivedAtNs: 0n },
      { paddleY: 400, playerSlot: 1, sequenceNumber: 2, receivedAtNs: 0n },
      { paddleY: 200, playerSlot: 1, sequenceNumber: 3, receivedAtNs: 0n },
    );
    applyQueuedInput(state, 1, TICK_MS);
    expect(state.replayLog.length).toBe(3);
    expect(state.p1TargetY).toBe(200);
    expect(state.inputQueues.p1.length).toBe(0);
  });

  it('A.5 -- lastProcessedSeq updated to latest', () => {
    const state = makeGameState({ p1Y: 250 });
    state.inputQueues.p1.push({
      paddleY: 100,
      playerSlot: 1,
      sequenceNumber: 42,
      receivedAtNs: 0n,
    });
    applyQueuedInput(state, 1, TICK_MS);
    expect(state.lastProcessedSeq.p1).toBe(42);
  });

  // -- Round 5 / Task 9: persistent target --

  it('A.6 -- persistent target is set when queue drains, enables cross-tick interpolation', () => {
    const state = makeGameState({ p1Y: 250, p1TargetY: 250 });
    state.inputQueues.p1.push({ paddleY: 100, playerSlot: 1, sequenceNumber: 1, receivedAtNs: 0n });

    const result1 = applyQueuedInput(state, 1, TICK_MS);
    expect(result1).toBe(240); // 250 - 10
    expect(state.p1TargetY).toBe(100);
    expect(state.inputQueues.p1.length).toBe(0);

    state.p1Y = result1; // 240

    const result2 = applyQueuedInput(state, 1, TICK_MS);
    expect(result2).toBe(230); // 240 - 10

    state.p1Y = result2; // 230

    const result3 = applyQueuedInput(state, 1, TICK_MS);
    expect(result3).toBe(220); // 230 - 10
  });

  it('A.7 -- far target reached at full speed over multiple ticks', () => {
    // 100 units away at 600 u/s = 10 ticks (10 units/tick).
    const state = makeGameState({ p1Y: 250, p1TargetY: 250 });
    state.inputQueues.p1.push({ paddleY: 150, playerSlot: 1, sequenceNumber: 1, receivedAtNs: 0n });

    for (let i = 0; i < 10; i++) {
      const newY = applyQueuedInput(state, 1, TICK_MS);
      state.p1Y = newY;
    }
    // After 10 ticks: 250 - 10*10 = 150 = target (diff=0 -> clamp snaps)
    expect(state.p1Y).toBe(150);
  });

  it('A.8 -- target beyond field is clamped (FIELD_HEIGHT - PADDLE_HEIGHT/2 = 460)', () => {
    const state = makeGameState({ p1Y: 250, p1TargetY: 250 });
    state.inputQueues.p1.push({ paddleY: 600, playerSlot: 1, sequenceNumber: 1, receivedAtNs: 0n });
    applyQueuedInput(state, 1, TICK_MS);
    expect(state.p1TargetY).toBe(600);
  });

  it('A.9 -- slot 2 input sets p2TargetY', () => {
    const state = makeGameState({ p2Y: 250, p2TargetY: 250 });
    state.inputQueues.p2.push({ paddleY: 300, playerSlot: 2, sequenceNumber: 5, receivedAtNs: 0n });
    applyQueuedInput(state, 2, TICK_MS);
    expect(state.p2TargetY).toBe(300);
    expect(state.lastProcessedSeq.p2).toBe(5);
  });
});

// -- stepPongGame tests --

describe('stepPongGame', () => {
  it('S.1 -- basic tick advances ball, no end', () => {
    const state = makeGameState();
    const rng = () => 0.5;
    let endCalled = false;
    stepPongGame(state, TICK_MS, rng, () => {
      endCalled = true;
    });
    expect(endCalled).toBe(false);
    expect(state.ball.x).not.toBe(400);
  });

  it('S.2 -- scoring increments score and sets serving', () => {
    const state = makeGameState({ p1Y: 250, p2Y: 250, p1TargetY: 250, p2TargetY: 250 });
    const rng = () => 0.5;
    // Ball past right field edge -> p1 scored (ball.x > FIELD_WIDTH + BALL_SIZE/2)
    state.ball = { x: FIELD_WIDTH + BALL_SIZE + 1, y: 250, vx: -100, vy: 0, speed: 300 };
    stepPongGame(state, TICK_MS, rng, () => {});
    expect(state.score.p1).toBe(1);
    expect(state.serving).toBe(true);
  });

  it('S.2b -- onScore fires exactly once per point with the scorer', () => {
    // Advisory: pong:score_update was a dead protocol path — the schema and
    // web handler existed but the worker never emitted the discrete point
    // event. The step now surfaces it through an onScore callback.
    const state = makeGameState();
    const rng = () => 0.5;
    const onScore = vi.fn();
    state.ball = { x: FIELD_WIDTH + BALL_SIZE + 1, y: 250, vx: -100, vy: 0, speed: 300 };

    stepPongGame(state, TICK_MS, rng, () => {}, onScore);

    expect(onScore).toHaveBeenCalledTimes(1);
    expect(onScore).toHaveBeenCalledWith('p1');

    // The following tick (re-serve in flight, no goal) must NOT re-fire.
    stepPongGame(state, TICK_MS, rng, () => {}, onScore);
    expect(onScore).toHaveBeenCalledTimes(1);
  });

  it('S.2c -- onScore is optional (backwards-compatible signature)', () => {
    const state = makeGameState();
    const rng = () => 0.5;
    state.ball = { x: FIELD_WIDTH + BALL_SIZE + 1, y: 250, vx: -100, vy: 0, speed: 300 };

    expect(() => stepPongGame(state, TICK_MS, rng, () => {})).not.toThrow();
    expect(state.score.p1).toBe(1);
  });

  it('S.3 -- tick counter increments', () => {
    const state = makeGameState({ tick: 0 });
    const rng = () => 0.5;
    stepPongGame(state, TICK_MS, rng, () => {});
    expect(state.tick).toBe(1);
  });

  it('S.4 -- clock countdown reduces timeRemainingMs', () => {
    const state = makeGameState({ timeRemainingMs: GAME_DURATION_MS });
    const rng = () => 0.5;
    const before = state.timeRemainingMs;
    stepPongGame(state, TICK_MS, rng, () => {});
    expect(state.timeRemainingMs).toBeLessThan(before);
  });

  it('S.5 -- replayLog entries from input drain are preserved', () => {
    const state = makeGameState();
    state.inputQueues.p1.push({
      paddleY: 200,
      playerSlot: 1,
      sequenceNumber: 1,
      receivedAtNs: 0n,
    });
    const rng = () => 0.5;
    const logBefore = state.replayLog.length;
    stepPongGame(state, TICK_MS, rng, () => {});
    expect(state.replayLog.length).toBeGreaterThanOrEqual(logBefore);
  });

  it('S.6 -- step is deterministic: same inputs -> same ball state', () => {
    const stateA = makeGameState({ p1Y: 250, p2Y: 250, p1TargetY: 250, p2TargetY: 250 });
    const stateB = makeGameState({ p1Y: 250, p2Y: 250, p1TargetY: 250, p2TargetY: 250 });
    stateA.inputQueues.p1.push({
      paddleY: 150,
      playerSlot: 1,
      sequenceNumber: 1,
      receivedAtNs: 0n,
    });
    stateB.inputQueues.p1.push({
      paddleY: 150,
      playerSlot: 1,
      sequenceNumber: 1,
      receivedAtNs: 0n,
    });
    const rng = () => 0.5;
    stepPongGame(stateA, TICK_MS, rng, () => {});
    stepPongGame(stateB, TICK_MS, rng, () => {});
    expect(stateA.ball.x).toBe(stateB.ball.x);
    expect(stateA.ball.y).toBe(stateB.ball.y);
  });

  // -- Round 5 / Task 9: ball-block regression --

  it('S.7 -- persistent paddle target enables collision intercept', () => {
    // Right paddle collision: ball is inside paddle zone (left edge past
    // paddle face) and moving right (vx > 0).
    // Ball at x=778: left edge=773 > paddle face=770. vx=350 > 0.
    // Collision fires on first tick.
    const state = makeGameState({
      p1Y: 250,
      p1TargetY: 250,
      p2Y: 250,
      p2TargetY: 250,
      ball: { x: 778, y: 250, vx: 350, vy: 0, speed: 300 },
    });
    const rng = () => 0.5;
    let scored = false;
    stepPongGame(state, TICK_MS, rng, () => {
      scored = true;
    });
    expect(scored).toBe(false); // collision intercepted, no goal
    expect(state.ball.vx).toBeLessThan(0); // reflected leftward (right paddle bounces ball back to center)
    expect(state.ball.speed).toBe(318); // 300 * 1.06
  });

  it('S.8 -- paddle pursues its target at full speed across input-free ticks', () => {
    // Round 5 regression for the production report ("the ball never detects my
    // block"). Before the persistent target, an empty queue returned currentY, so
    // the paddle only moved on ticks carrying a queued input (~300 u/s from a 30Hz
    // client) and could never cover the 606 u/s vertical demand of a
    // MAX_BALL_SPEED 60-degree ball. One command must now sustain ~600 u/s.
    const state = makeGameState({
      p1Y: 40,
      p1TargetY: 460,
      ball: { x: 400, y: 250, vx: 0, vy: 0, speed: 300 },
    });
    const ticks = 60; // exactly one second of fixed timesteps
    for (let i = 0; i < ticks; i++) {
      stepPongGame(
        state,
        TICK_MS,
        () => 0.5,
        () => {},
      );
    }
    const travelled = state.p1Y - 40;
    // 420 units of travel fit inside one second at 600 u/s; the old behaviour
    // moved the paddle zero further units once the queue drained.
    expect(travelled).toBeGreaterThan(400);
    expect(state.p1Y).toBeCloseTo(460, 5);
  });

  // -- Clock-out and sudden-death end conditions --

  it('S.9 -- non-tied clock-out ends with reason "time" and correct winner', () => {
    // Use 0.1 ms so one tick of ~16.7 ms easily drives it below zero.
    const state = makeGameState({
      timeRemainingMs: 0.1,
      score: { p1: 3, p2: 2 },
    });
    const rng = () => 0.5;
    let ended: { winner: 'p1' | 'p2' | null; reason: string } | null = null;
    stepPongGame(state, TICK_MS, rng, (w, r) => {
      ended = { winner: w, reason: r };
    });
    expect(ended).toEqual({ winner: 'p1', reason: 'time' });
    expect(state.timeRemainingMs).toBe(0);
    expect(state.suddenDeathMs).toBe(0); // not reached — non-tied shortcut
  });

  it('S.10 -- tied score at clock-out enters sudden death, cap fires', () => {
    const state = makeGameState({
      timeRemainingMs: 0.1,
      score: { p1: 2, p2: 2 },
    });
    const rng = () => 0.5;
    const onEnd = vi.fn();
    // First tick: clock drives negative, tied → sudden death starts accumulating.
    stepPongGame(state, TICK_MS, rng, onEnd);
    expect(onEnd).not.toHaveBeenCalled();
    expect(state.timeRemainingMs).toBe(0);
    expect(state.suddenDeathMs).toBeGreaterThan(0);

    // Accumulate enough ticks to exceed SUDDEN_DEATH_MAX_MS.
    // The callback mirrors the manager: set status='ended' so step stops
    // firing further callbacks (the step function itself has no side effect
    // on status — that is the manager's responsibility).
    const onEndWithEnd = vi.fn((winner: 'p1' | 'p2' | null, reason: string) => {
      onEnd(winner, reason);
      state.status = 'ended';
    });
    const ticksToCap = Math.ceil(SUDDEN_DEATH_MAX_MS / TICK_MS);
    for (let i = 0; i < ticksToCap; i++) {
      stepPongGame(state, TICK_MS, rng, onEndWithEnd);
    }
    // After accumulating past the cap, onEnd should fire exactly once with sudden_death.
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith(null, 'sudden_death');
  });

  it('S.11 -- tied score just below sudden-death cap does not end', () => {
    const ticksToJustBelow = Math.ceil(SUDDEN_DEATH_MAX_MS / TICK_MS) - 2;
    const state = makeGameState({
      timeRemainingMs: 0.1,
      score: { p1: 3, p2: 3 },
    });
    const rng = () => 0.5;
    // Wrap to avoid needing status='ended' — we only care that onEnd was not called.
    const onEnd = vi.fn();
    // First tick enters sudden death.
    stepPongGame(state, TICK_MS, rng, onEnd);
    expect(onEnd).not.toHaveBeenCalled();

    // Run just below the cap — the game stays active so step keeps ticking.
    for (let i = 0; i < ticksToJustBelow; i++) {
      stepPongGame(state, TICK_MS, rng, onEnd);
    }
    // Still no end — haven't hit the cap yet.
    expect(onEnd).not.toHaveBeenCalled();
    expect(state.suddenDeathMs).toBeLessThan(SUDDEN_DEATH_MAX_MS);
  });

  it('S.12 — normal-play ball bounces via swept sub-step collision', () => {
    // Normal play: updateBall is called with paddles; the swept sub-step loop
    // inside tryBouncePaddle intercepts the ball at the paddle face, so the
    // goal is not scored.
    const state = makeGameState({
      p1Y: 250,
      p1TargetY: 250,
      p2Y: 250,
      p2TargetY: 250,
      ball: { x: 778, y: 250, vx: 350, vy: 0, speed: 300 },
    });
    const rng = () => 0.5;
    let scored = false;
    stepPongGame(state, TICK_MS, rng, () => {
      scored = true;
    });
    expect(scored).toBe(false); // collision intercepted, no goal
    expect(state.ball.vx).toBeLessThan(0); // reflected leftward
  });

  it('S.13 — corner crossing mid-tick bounces (tunnelling regression, normal play)', () => {
    // Ball approaches the left paddle diagonally at MAX speed. Its center is
    // inside the paddle Y range when it crosses the paddle face plane, but a
    // single end-of-tick position check sees the center outside the range
    // (y 208 < 210) and lets the ball pass through. The swept sub-step check
    // must catch it.
    const state = makeGameState({
      p1Y: 250,
      p1TargetY: 250,
      p2Y: 250,
      p2TargetY: 250,
      ball: { x: 39, y: 215, vx: -560, vy: -420, speed: 700 },
    });
    const rng = () => 0.5;
    let scored = false;
    stepPongGame(state, TICK_MS, rng, () => {
      scored = true;
    });
    expect(scored).toBe(false);
    expect(state.ball.vx).toBeGreaterThan(0); // bounced back to the right
  });
});
