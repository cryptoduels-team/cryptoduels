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
  DEFAULT_MAX_BALL_SPEED,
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
  SUDDEN_DEATH_MAX_MS,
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

  it('PP.6 — bounces off top wall: vy flips positive after sub-step bounce', () => {
    // With sub-stepping the ball hits the wall mid-tick, bounces, and
    // continues in the remaining sub-steps so y > BALL_SIZE/2 at the end.
    const ball: BallState = {
      x: FIELD_WIDTH / 2,
      y: 2,
      vx: 200,
      vy: -300,
      speed: 300,
    };
    const result = updateBall(ball, 16);

    expect(result.y).toBeGreaterThan(BALL_SIZE / 2);
    expect(result.vy).toBeGreaterThan(0);
  });

  it('PP.7 — bounces off bottom wall: vy flips negative after sub-step bounce', () => {
    const ball: BallState = {
      x: FIELD_WIDTH / 2,
      y: FIELD_HEIGHT - 2,
      vx: 200,
      vy: 300,
      speed: 300,
    };
    const result = updateBall(ball, 16);

    expect(result.y).toBeLessThan(FIELD_HEIGHT - BALL_SIZE / 2);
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

  it('PP.T — tunnelling regression: ball passes through paddle Y-range mid-tick, caught by sub-step loop', () => {
    // Ball starts just inside the paddle top edge (y=280 < 290 = top of range)
    // and moves down fast enough that the final position y=291.2 is OUTSIDE
    // the range → positional check misses it.  Sub-stepping catches the
    // collision at the first sub-step.
    const paddleY = FIELD_HEIGHT / 2;

    const ball: BallState = {
      x: 36,
      y: 280,
      vx: -500,
      vy: 700,
      speed: Math.sqrt(500 * 500 + 700 * 700),
    };

    // Displacement: 860 * 0.016 ≈ 13.76 → 4 sub-steps of 4 u each.
    // Step 0: y ≈ 282.8 which is inside [210, 290] → collision detected.
    // Final (no sub-step): y = 291.2 > 290 → missed.
    const result = updateBall(ball, 16, {
      paddles: [{ paddleY, side: 'left' }],
    });

    expect(result).not.toBeNull();
    if (result === null) throw new Error('expected non-null bounce');
    expect(result.vx).toBeGreaterThan(0);
  });

  it('PP.T2 — right paddle: same tunnelling regression scenario', () => {
    const paddleY = FIELD_HEIGHT / 2;

    const ball: BallState = {
      x: 764,
      y: 280,
      vx: 500,
      vy: 700,
      speed: Math.sqrt(500 * 500 + 700 * 700),
    };

    // Left edge of ball at x=764 is 764-5=759. Right paddle face is at
    // x=770.  At sub-step 0 the ball is at x≈762, ballEdge=757 still < 770,
    // and y≈282.8 ∈ [210, 290] → collision.  Without sub-stepping the
    // final y=291.2 > 290 → missed.
    const result = updateBall(ball, 16, {
      paddles: [{ paddleY, side: 'right' }],
    });

    expect(result).not.toBeNull();
    if (result === null) throw new Error('expected non-null bounce');
    expect(result.vx).toBeLessThan(0);
  });

  it('PP.T3 — sudden-death: collision works with speed > DEFAULT_MAX_BALL_SPEED', () => {
    const paddleY = FIELD_HEIGHT / 2;

    const ball: BallState = {
      x: 36,
      y: 280,
      vx: -500,
      vy: 700,
      speed: 1000, // above 700 cap
    };

    // With infinite ceiling (sudden death), the ball bounces with
    // accelerated speed, never clamped at 700.
    const result = updateBall(ball, 16, {
      maxBallSpeed: Infinity,
      paddles: [{ paddleY, side: 'left' }],
    });

    expect(result).not.toBeNull();
    if (result === null) throw new Error('expected non-null bounce');

    // Speed increased by SPEED_INCREMENT, no cap applied.
    expect(result.speed).toBeCloseTo(1000 * SPEED_INCREMENT, 5);
    // Result exceeds the normal cap — proves sudden-death ceiling works.
    expect(result.speed).toBeGreaterThan(DEFAULT_MAX_BALL_SPEED);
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

describe('PongPhysics — sub-step determinism (PP.D)', () => {
  it('PP.D1 — same step sequence produces identical state at high speed', () => {
    const ball1: BallState = {
      x: FIELD_WIDTH / 2,
      y: FIELD_HEIGHT / 2,
      vx: 500,
      vy: 500,
      speed: 707,
    };
    const ball2: BallState = { ...ball1 };

    // Run 10 ticks (16 ms each) with identical options.
    for (let i = 0; i < 10; i++) {
      const updated1 = updateBall(ball1, 16, { maxBallSpeed: 700 });
      const updated2 = updateBall(ball2, 16, { maxBallSpeed: 700 });
      expect(updated1).toEqual(updated2);
      Object.assign(ball1, updated1);
      Object.assign(ball2, updated2);
    }
  });

  it('PP.D2 — same high-speed sequence with sudden-death ceiling', () => {
    const ball1: BallState = {
      x: FIELD_WIDTH / 2,
      y: FIELD_HEIGHT / 2,
      vx: 500,
      vy: 500,
      speed: 1500,
    };
    const ball2: BallState = { ...ball1 };

    for (let i = 0; i < 10; i++) {
      const updated1 = updateBall(ball1, 16, { maxBallSpeed: Infinity });
      const updated2 = updateBall(ball2, 16, { maxBallSpeed: Infinity });
      expect(updated1).toEqual(updated2);
      Object.assign(ball1, updated1);
      Object.assign(ball2, updated2);
    }
  });
});

describe('PongPhysics — sub-step guard (PP.G)', () => {
  it('PP.G1 — extreme speed does not unroll the sub-step loop (bounded by MAX_SUB_STEPS)', () => {
    const ball: BallState = {
      x: FIELD_WIDTH / 2,
      y: FIELD_HEIGHT / 2,
      vx: 4000,
      vy: 4000,
      speed: 5657, // ≈ sqrt(4000² + 4000²)
    };

    // Disp ≈ 5657 * 0.016 ≈ 90.5 → ceil(90.5/4) = 23 sub-steps.
    // Should complete without throwing or hanging.
    expect(() => updateBall(ball, 16, { maxBallSpeed: Infinity })).not.toThrow();
  });
});

describe('PongPhysics — constants (PP.C)', () => {
  it('PP.C1 — SUDDEN_DEATH_MAX_MS is 3 minutes, not 30 seconds', () => {
    expect(SUDDEN_DEATH_MAX_MS).toBe(180_000);
  });
});

describe('PongPhysics — edge-accurate paddle hitbox (PP.H)', () => {
  // Paddle p1Y=250, halfH=40 → center range [210, 290]. Ball radius 5 →
  // edge-overlap range [205, 295].
  const PADDLE_Y = 250;

  it('PP.H1 — ball center above paddle range but edge overlapping still bounces', () => {
    const ball: BallState = { x: 34, y: 206, vx: -300, vy: 0, speed: 300 };
    const hit = checkPaddleCollision(ball, PADDLE_Y, 'left');
    expect(hit).not.toBeNull();
  });

  it('PP.H2 — ball center below paddle range but edge overlapping still bounces', () => {
    const ball: BallState = { x: 34, y: 294, vx: -300, vy: 0, speed: 300 };
    const hit = checkPaddleCollision(ball, PADDLE_Y, 'left');
    expect(hit).not.toBeNull();
  });

  it('PP.H3 — ball edge outside paddle range does not bounce (no phantom hitbox)', () => {
    const above: BallState = { x: 34, y: 204, vx: -300, vy: 0, speed: 300 };
    const below: BallState = { x: 34, y: 296, vx: -300, vy: 0, speed: 300 };
    expect(checkPaddleCollision(above, PADDLE_Y, 'left')).toBeNull();
    expect(checkPaddleCollision(below, PADDLE_Y, 'left')).toBeNull();
  });

  it('PP.H4 — bounce offset clamped to [-1, 1]: angle never exceeds MAX_BOUNCE_ANGLE', () => {
    const ball: BallState = { x: 34, y: 206, vx: -300, vy: 0, speed: 300 };
    const hit = checkPaddleCollision(ball, PADDLE_Y, 'left');
    expect(hit).not.toBeNull();
    const newSpeed = Math.min(300 * SPEED_INCREMENT, DEFAULT_MAX_BALL_SPEED);
    expect(Math.abs(hit!.vx)).toBeCloseTo(newSpeed * Math.cos(Math.PI / 3), 6);
    expect(Math.abs(hit!.vy)).toBeCloseTo(newSpeed * Math.sin(Math.PI / 3), 6);
  });
});

describe('PongPhysics — sub-step velocity scaling (PP.V)', () => {
  it('PP.V1 — capped sub-steps bound per-tick displacement and preserve direction', () => {
    // dt=16ms, speed 60000 → disp 960. maxSubSteps=2 → subDt=8ms →
    // subDisp=480 > 4 → scale=4/480. Total movement = 2 sub-steps × 4u = 8u.
    const ball: BallState = { x: 400, y: 250, vx: 60000, vy: 0, speed: 60000 };
    const out = updateBall(ball, 16, { maxSubSteps: 2 });
    expect(out.x).toBeCloseTo(408, 6);
    expect(out.y).toBe(250);
    expect(out.vx).toBeCloseTo(500, 6); // 60000 × (4/480)
    expect(out.speed).toBeCloseTo(500, 6);
  });

  it('PP.V2 — default cap: extreme sudden-death speed stays bounded and finite', () => {
    // disp = 60000 × 0.016 = 960 → 200 sub-steps (cap), each ≤ 4u → total
    // path ≤ 800u with two wall bounces. Speed scales to 60000 × (4/4.8).
    const ball: BallState = { x: 400, y: 250, vx: 0, vy: 60000, speed: 60000 };
    const out = updateBall(ball, 16);
    expect(out.x).toBe(400);
    expect(out.y).toBeGreaterThanOrEqual(BALL_SIZE / 2);
    expect(out.y).toBeLessThanOrEqual(FIELD_HEIGHT - BALL_SIZE / 2);
    expect(Number.isFinite(out.y)).toBe(true);
    expect(Number.isFinite(out.vy)).toBe(true);
    expect(out.speed).toBeCloseTo(50000, 6);
  });
});

describe('PongPhysics — determinism with paddles (PP.D3)', () => {
  it('PP.D3 — identical state + paddles sequences stay bitwise identical (worker/client parity)', () => {
    const a: BallState = { x: 700, y: 250, vx: -500, vy: 260, speed: 560 };
    const b: BallState = { ...a };
    const dt = 1000 / 60;
    for (let i = 0; i < 600; i++) {
      // Paddle positions oscillate deterministically (same for both sides).
      const p1Y = 250 + 120 * Math.sin(i / 17);
      const p2Y = 250 + 120 * Math.cos(i / 23);
      const opts = {
        paddles: [
          { paddleY: p1Y, side: 'left' as const },
          { paddleY: p2Y, side: 'right' as const },
        ],
      };
      const nextA = updateBall(a, dt, opts);
      const nextB = updateBall(b, dt, opts);
      expect(nextA.x).toBe(nextB.x);
      expect(nextA.y).toBe(nextB.y);
      expect(nextA.vx).toBe(nextB.vx);
      expect(nextA.vy).toBe(nextB.vy);
      expect(nextA.speed).toBe(nextB.speed);
      Object.assign(a, nextA);
      Object.assign(b, nextB);
    }
  });
});

describe('PongPhysics — resetBall rng guard (PP.R)', () => {
  it('PP.R1 — throws RangeError on non-finite rng output (fail fast, no NaN propagation)', () => {
    expect(() => resetBall('right', () => Number.NaN)).toThrow(RangeError);
    expect(() => resetBall('left', () => Number.NaN)).toThrow(RangeError);
    expect(() => resetBall('right', () => 1)).toThrow(RangeError);
    expect(() => resetBall('left', () => 1)).toThrow(RangeError);
    expect(() => resetBall('right', () => -0.5)).toThrow(RangeError);
    expect(() => resetBall('left', () => -0.5)).toThrow(RangeError);
  });
});

describe('PongPhysics — right-paddle edge hitbox mirror (PP.H5-H7)', () => {
  const PADDLE_Y = 250;
  const RIGHT_X = FIELD_WIDTH - PADDLE_MARGIN - PADDLE_WIDTH / 2 + BALL_SIZE / 2 - 1;

  it('PP.H5 — ball center above paddle range but edge overlapping still bounces', () => {
    const ball: BallState = { x: RIGHT_X, y: 206, vx: 300, vy: 0, speed: 300 };
    expect(checkPaddleCollision(ball, PADDLE_Y, 'right')).not.toBeNull();
  });

  it('PP.H6 — ball center below paddle range but edge overlapping still bounces', () => {
    const ball: BallState = { x: RIGHT_X, y: 294, vx: 300, vy: 0, speed: 300 };
    expect(checkPaddleCollision(ball, PADDLE_Y, 'right')).not.toBeNull();
  });

  it('PP.H7 — ball edge outside paddle range does not bounce (no phantom hitbox)', () => {
    const above: BallState = { x: RIGHT_X, y: 204, vx: 300, vy: 0, speed: 300 };
    const below: BallState = { x: RIGHT_X, y: 296, vx: 300, vy: 0, speed: 300 };
    expect(checkPaddleCollision(above, PADDLE_Y, 'right')).toBeNull();
    expect(checkPaddleCollision(below, PADDLE_Y, 'right')).toBeNull();
  });
});

describe('PongPhysics — sub-step velocity scaling (PP.V — no-scaling guard)', () => {
  it('PP.V3 — normal play at the speed ceiling never engages the scaling guard', () => {
    // Ceiling-speed ball (700 u/s), default caps: disp ≈ 11.7 u → 3 sub-steps
    // of ≤ 4 u, subDisp ≪ maxStepSize → no scaling. Pins that the guard is a
    // genuine conditional, not an always-on transform (mutation kill).
    const ball: BallState = { x: 400, y: 250, vx: 700, vy: 0, speed: 700 };
    const out = updateBall(ball, 1000 / 60, {
      paddles: [
        { paddleY: 100, side: 'left' },
        { paddleY: 100, side: 'right' },
      ], // out of the way
    });
    expect(out.speed).toBe(700);
    expect(out.vx).toBe(700);
    expect(out.vy).toBe(0);
    expect(out.x).toBeCloseTo(400 + (700 * (1000 / 60)) / 1000, 6);
  });
});
