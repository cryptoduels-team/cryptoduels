/**
 * Pong physics — unit assertions for the public surface.
 *
 * Ports the example-based tests from the previous `apps/web/src/games/pong/`
 * location plus the new `interpolatePaddle` + `resetBall(rng)` coverage that
 * the shared-package signature requires. Determinism + paddle clamp
 * invariants are in `physics.property.test.ts`.
 */

import { describe, expect, it } from 'vitest';
import {
  BALL_SIZE,
  type BallState,
  checkPaddleCollision,
  checkScore,
  clampPaddleY,
  createInitialState,
  FIELD_HEIGHT,
  FIELD_WIDTH,
  GAME_DURATION_MS,
  INITIAL_BALL_SPEED,
  interpolatePaddle,
  MAX_PADDLE_SPEED,
  PADDLE_HEIGHT,
  PADDLE_MARGIN,
  PADDLE_WIDTH,
  resetBall,
  SPEED_INCREMENT,
  updateBall,
} from './physics.js';

describe('PongPhysics — createInitialState', () => {
  it('PP.1 — returns correct initial state: ball centered, velocity 0, score 0-0, serving=true', () => {
    const state = createInitialState();

    expect(state.ball).toEqual({
      x: FIELD_WIDTH / 2,
      y: FIELD_HEIGHT / 2,
      vx: 0,
      vy: 0,
      speed: INITIAL_BALL_SPEED,
    });
    expect(state.p1Y).toBe(FIELD_HEIGHT / 2);
    expect(state.p2Y).toBe(FIELD_HEIGHT / 2);
    expect(state.score).toEqual({ p1: 0, p2: 0 });
    expect(state.serving).toBe(true);
    expect(state.timeRemainingMs).toBe(GAME_DURATION_MS);
  });
});

describe('PongPhysics — clampPaddleY', () => {
  it('PP.2 — returns value unchanged when within valid range', () => {
    expect(clampPaddleY(FIELD_HEIGHT / 2)).toBe(FIELD_HEIGHT / 2);
  });

  it('PP.3 — clamps to PADDLE_HEIGHT/2 when value is below minimum', () => {
    expect(clampPaddleY(-10)).toBe(PADDLE_HEIGHT / 2);
    expect(clampPaddleY(0)).toBe(PADDLE_HEIGHT / 2);
  });

  it('PP.4 — clamps to FIELD_HEIGHT - PADDLE_HEIGHT/2 when value is above maximum', () => {
    const max = FIELD_HEIGHT - PADDLE_HEIGHT / 2;
    expect(clampPaddleY(FIELD_HEIGHT + 50)).toBe(max);
    expect(clampPaddleY(FIELD_HEIGHT)).toBe(max);
  });
});

describe('PongPhysics — updateBall', () => {
  it('PP.5 — moves ball by vx*dt and vy*dt with no wall collision', () => {
    const ball: BallState = {
      x: FIELD_WIDTH / 2,
      y: FIELD_HEIGHT / 2,
      vx: 200,
      vy: 100,
      speed: 300,
    };
    const result = updateBall(ball, 16);

    expect(result.x).toBeCloseTo(ball.x + 200 * 0.016);
    expect(result.y).toBeCloseTo(ball.y + 100 * 0.016);
    expect(result.vx).toBe(200);
    expect(result.vy).toBe(100);
  });

  it('PP.6 — bounces off top wall: vy flips positive when ball.y < BALL_SIZE/2', () => {
    const ball: BallState = {
      x: FIELD_WIDTH / 2,
      y: 2,
      vx: 200,
      vy: -300,
      speed: 300,
    };
    const result = updateBall(ball, 16);

    expect(result.y).toBe(BALL_SIZE / 2);
    expect(result.vy).toBeGreaterThan(0);
  });

  it('PP.7 — bounces off bottom wall: vy flips negative when ball.y > FIELD_HEIGHT - BALL_SIZE/2', () => {
    const ball: BallState = {
      x: FIELD_WIDTH / 2,
      y: FIELD_HEIGHT - 2,
      vx: 200,
      vy: 300,
      speed: 300,
    };
    const result = updateBall(ball, 16);

    expect(result.y).toBe(FIELD_HEIGHT - BALL_SIZE / 2);
    expect(result.vy).toBeLessThan(0);
  });
});

describe('PongPhysics — checkPaddleCollision', () => {
  it('PP.8 — returns new BallState with reversed vx and increased speed on left paddle hit', () => {
    const paddleY = FIELD_HEIGHT / 2;
    const paddleFace = PADDLE_MARGIN + PADDLE_WIDTH / 2;

    const ball: BallState = {
      x: paddleFace + BALL_SIZE / 2 - 1,
      y: paddleY,
      vx: -300,
      vy: 0,
      speed: 300,
    };

    const result = checkPaddleCollision(ball, paddleY, 'left');

    expect(result).not.toBeNull();
    if (result === null) throw new Error('expected non-null bounce result');
    expect(result.vx).toBeGreaterThan(0);
    expect(result.speed).toBeCloseTo(300 * SPEED_INCREMENT);
    expect(result.x).toBe(paddleFace + BALL_SIZE / 2);
  });

  it('PP.9 — returns null when ball is above paddle (miss)', () => {
    const paddleY = FIELD_HEIGHT / 2;
    const paddleFace = PADDLE_MARGIN + PADDLE_WIDTH / 2;

    const ball: BallState = {
      x: paddleFace + BALL_SIZE / 2 - 1,
      y: paddleY - PADDLE_HEIGHT / 2 - 20,
      vx: -300,
      vy: 0,
      speed: 300,
    };

    expect(checkPaddleCollision(ball, paddleY, 'left')).toBeNull();
  });

  it('PP.9b — right paddle hit: bounces left with increased speed', () => {
    const paddleY = FIELD_HEIGHT / 2;
    const paddleFace = FIELD_WIDTH - PADDLE_MARGIN - PADDLE_WIDTH / 2;

    const ball: BallState = {
      x: paddleFace - BALL_SIZE / 2 + 1,
      y: paddleY,
      vx: 300,
      vy: 0,
      speed: 300,
    };

    const result = checkPaddleCollision(ball, paddleY, 'right');

    expect(result).not.toBeNull();
    if (result === null) throw new Error('expected non-null bounce result');
    expect(result.vx).toBeLessThan(0);
    expect(result.speed).toBeCloseTo(300 * SPEED_INCREMENT);
    expect(result.x).toBe(paddleFace - BALL_SIZE / 2);
  });

  it('PP.9c — right side: returns null when ball moves away from paddle', () => {
    const paddleY = FIELD_HEIGHT / 2;
    const ball: BallState = {
      x: FIELD_WIDTH - PADDLE_MARGIN,
      y: paddleY,
      vx: -300,
      vy: 0,
      speed: 300,
    };

    expect(checkPaddleCollision(ball, paddleY, 'right')).toBeNull();
  });

  it('PP.9d — left side: returns null when ball moves away (vx > 0)', () => {
    const paddleY = FIELD_HEIGHT / 2;
    const ball: BallState = {
      x: PADDLE_MARGIN,
      y: paddleY,
      vx: 300,
      vy: 0,
      speed: 300,
    };

    expect(checkPaddleCollision(ball, paddleY, 'left')).toBeNull();
  });
});

describe('PongPhysics — checkScore', () => {
  it('PP.10 — returns p2 when ball exits left boundary', () => {
    const ball: BallState = {
      x: BALL_SIZE / 2 - 1,
      y: FIELD_HEIGHT / 2,
      vx: -300,
      vy: 0,
      speed: 300,
    };

    expect(checkScore(ball)).toBe('p2');
  });

  it('PP.10b — returns p1 when ball exits right boundary', () => {
    const ball: BallState = {
      x: FIELD_WIDTH - BALL_SIZE / 2 + 1,
      y: FIELD_HEIGHT / 2,
      vx: 300,
      vy: 0,
      speed: 300,
    };

    expect(checkScore(ball)).toBe('p1');
  });

  it('PP.10c — returns null while the ball is in play', () => {
    const ball: BallState = {
      x: FIELD_WIDTH / 2,
      y: FIELD_HEIGHT / 2,
      vx: 300,
      vy: 0,
      speed: 300,
    };

    expect(checkScore(ball)).toBeNull();
  });
});

describe('PongPhysics — resetBall (seeded RNG)', () => {
  it('PP.11 — serves left has negative vx; serves right has positive vx', () => {
    const constRng = () => 0.5; // angle var = 0 → straight horizontal
    expect(resetBall('left', constRng).vx).toBeLessThan(0);
    expect(resetBall('right', constRng).vx).toBeGreaterThan(0);
  });

  it('PP.12 — rng=0.5 produces zero vertical velocity (straight serve)', () => {
    const ball = resetBall('right', () => 0.5);
    expect(ball.vy).toBeCloseTo(0, 10);
  });

  it('PP.13 — same rng output → identical BallState (determinism gate)', () => {
    const rngA = () => 0.7;
    const rngB = () => 0.7;
    expect(resetBall('left', rngA)).toEqual(resetBall('left', rngB));
  });

  it('PP.14 — ball begins centred regardless of side', () => {
    const ball = resetBall('right', () => 0.3);
    expect(ball.x).toBe(FIELD_WIDTH / 2);
    expect(ball.y).toBe(FIELD_HEIGHT / 2);
  });
});

describe('PongPhysics — interpolatePaddle (speed clamp)', () => {
  it('PP.15 — reaches target instantly when |diff| < 1 unit (anti-jitter tolerance)', () => {
    const current = 250;
    const target = 250.4;
    expect(interpolatePaddle(current, target, 16)).toBe(clampPaddleY(target));
  });

  it('PP.16 — large target jump is clamped to MAX_PADDLE_SPEED * dt', () => {
    // Full-field teleport claim: target = 450 from current = 50, dt = 16 ms.
    // Max step = 600 * 0.016 = 9.6 game units. Result must NOT jump 400.
    const current = 50;
    const target = 450;
    const dtMs = 16;
    const result = interpolatePaddle(current, target, dtMs);
    const maxStep = MAX_PADDLE_SPEED * (dtMs / 1000);

    expect(result).toBeCloseTo(current + maxStep, 5);
    expect(result).toBeLessThan(target);
  });

  it('PP.17 — movement direction matches sign(target - current)', () => {
    expect(interpolatePaddle(100, 500, 16)).toBeGreaterThan(100); // upward
    expect(interpolatePaddle(400, 100, 16)).toBeLessThan(400); // downward
  });

  it('PP.18 — result is always inside paddle bounds even if target is out of field', () => {
    const min = PADDLE_HEIGHT / 2;
    const max = FIELD_HEIGHT - PADDLE_HEIGHT / 2;
    const r1 = interpolatePaddle(min, -1000, 1000);
    const r2 = interpolatePaddle(max, FIELD_HEIGHT + 1000, 1000);
    expect(r1).toBeGreaterThanOrEqual(min);
    expect(r2).toBeLessThanOrEqual(max);
  });
});
