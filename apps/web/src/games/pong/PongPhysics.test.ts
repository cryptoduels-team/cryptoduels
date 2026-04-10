import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/lib/random', () => ({
  cryptoRandomSignedFloat: vi.fn().mockReturnValue(0.1),
}));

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
  PADDLE_HEIGHT,
  PADDLE_MARGIN,
  PADDLE_WIDTH,
  SPEED_INCREMENT,
  updateBall,
} from './PongPhysics.js';

describe('PongPhysics', () => {
  describe('createInitialState', () => {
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

  describe('clampPaddleY', () => {
    it('PP.2 — returns value unchanged when within valid range', () => {
      const mid = FIELD_HEIGHT / 2;
      expect(clampPaddleY(mid)).toBe(mid);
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

  describe('updateBall', () => {
    it('PP.5 — moves ball by vx*dt and vy*dt with no wall collision', () => {
      const ball: BallState = {
        x: FIELD_WIDTH / 2,
        y: FIELD_HEIGHT / 2,
        vx: 200,
        vy: 100,
        speed: 300,
      };
      const dt = 16; // 16ms
      const result = updateBall(ball, dt);

      expect(result.x).toBeCloseTo(ball.x + 200 * 0.016);
      expect(result.y).toBeCloseTo(ball.y + 100 * 0.016);
      expect(result.vx).toBe(200);
      expect(result.vy).toBe(100);
    });

    it('PP.6 — bounces off top wall: vy flips positive when ball.y < BALL_SIZE/2', () => {
      const ball: BallState = {
        x: FIELD_WIDTH / 2,
        y: 2, // very close to top
        vx: 200,
        vy: -300, // moving upward
        speed: 300,
      };
      const result = updateBall(ball, 16);

      expect(result.y).toBe(BALL_SIZE / 2);
      expect(result.vy).toBeGreaterThan(0);
    });

    it('PP.7 — bounces off bottom wall: vy flips negative when ball.y > FIELD_HEIGHT - BALL_SIZE/2', () => {
      const ball: BallState = {
        x: FIELD_WIDTH / 2,
        y: FIELD_HEIGHT - 2, // very close to bottom
        vx: 200,
        vy: 300, // moving downward
        speed: 300,
      };
      const result = updateBall(ball, 16);

      expect(result.y).toBe(FIELD_HEIGHT - BALL_SIZE / 2);
      expect(result.vy).toBeLessThan(0);
    });
  });

  describe('checkPaddleCollision', () => {
    it('PP.8 — returns new BallState with reversed vx and increased speed on left paddle hit', () => {
      const paddleY = FIELD_HEIGHT / 2;
      const paddleFace = PADDLE_MARGIN + PADDLE_WIDTH / 2;

      const ball: BallState = {
        x: paddleFace + BALL_SIZE / 2 - 1, // ball edge crossing paddle face
        y: paddleY, // center hit
        vx: -300,
        vy: 0,
        speed: 300,
      };

      const result = checkPaddleCollision(ball, paddleY, 'left');

      expect(result).not.toBeNull();
      // biome-ignore lint/style/noNonNullAssertion: test — result verified non-null by expect above
      expect(result!.vx).toBeGreaterThan(0); // reversed direction
      // biome-ignore lint/style/noNonNullAssertion: test — result verified non-null by expect above
      expect(result!.speed).toBeCloseTo(300 * SPEED_INCREMENT);
      // biome-ignore lint/style/noNonNullAssertion: test — result verified non-null by expect above
      expect(result!.x).toBe(paddleFace + BALL_SIZE / 2); // repositioned outside paddle
    });

    it('PP.9 — returns null when ball is above paddle (miss)', () => {
      const paddleY = FIELD_HEIGHT / 2;
      const paddleFace = PADDLE_MARGIN + PADDLE_WIDTH / 2;

      const ball: BallState = {
        x: paddleFace + BALL_SIZE / 2 - 1,
        y: paddleY - PADDLE_HEIGHT / 2 - 20, // well above paddle
        vx: -300,
        vy: 0,
        speed: 300,
      };

      const result = checkPaddleCollision(ball, paddleY, 'left');
      expect(result).toBeNull();
    });
  });

  describe('checkScore', () => {
    it('PP.10 — returns p2 when ball exits left boundary', () => {
      const ball: BallState = {
        x: BALL_SIZE / 2 - 1, // past left edge
        y: FIELD_HEIGHT / 2,
        vx: -300,
        vy: 0,
        speed: 300,
      };

      expect(checkScore(ball)).toBe('p2');
    });
  });
});
