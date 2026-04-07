import { describe, it, expect, vi } from 'vitest';

vi.mock('@/shared/lib/random', () => ({
  cryptoRandomSignedFloat: vi.fn().mockReturnValue(0.1),
}));

import {
  createInitialState,
  clampPaddleY,
  updateBall,
  checkPaddleCollision,
  checkScore,
  FIELD_WIDTH,
  FIELD_HEIGHT,
  PADDLE_WIDTH,
  PADDLE_HEIGHT,
  PADDLE_MARGIN,
  BALL_SIZE,
  INITIAL_BALL_SPEED,
  SPEED_INCREMENT,
  MAX_BALL_SPEED,
  MAX_BOUNCE_ANGLE,
  GAME_DURATION_MS,
  type BallState,
} from './PongPhysics.js';

describe('PongPhysics', () => {
  // PP.1
  describe('createInitialState', () => {
    it('returns correct initial state: ball centered, velocity 0, score 0-0, serving=true', () => {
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

  // PP.2 - PP.4
  describe('clampPaddleY', () => {
    it('returns value unchanged when within valid range', () => {
      const mid = FIELD_HEIGHT / 2;
      expect(clampPaddleY(mid)).toBe(mid);
    });

    it('clamps to PADDLE_HEIGHT/2 when value is below minimum', () => {
      expect(clampPaddleY(-10)).toBe(PADDLE_HEIGHT / 2);
      expect(clampPaddleY(0)).toBe(PADDLE_HEIGHT / 2);
    });

    it('clamps to FIELD_HEIGHT - PADDLE_HEIGHT/2 when value is above maximum', () => {
      const max = FIELD_HEIGHT - PADDLE_HEIGHT / 2;
      expect(clampPaddleY(FIELD_HEIGHT + 50)).toBe(max);
      expect(clampPaddleY(FIELD_HEIGHT)).toBe(max);
    });
  });

  // PP.5 - PP.7
  describe('updateBall', () => {
    it('moves ball by vx*dt and vy*dt with no wall collision', () => {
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

    it('bounces off top wall: vy flips positive when ball.y < BALL_SIZE/2', () => {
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

    it('bounces off bottom wall: vy flips negative when ball.y > FIELD_HEIGHT - BALL_SIZE/2', () => {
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

  // PP.8 - PP.9
  describe('checkPaddleCollision', () => {
    it('returns new BallState with reversed vx and increased speed on left paddle hit', () => {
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
      expect(result!.vx).toBeGreaterThan(0); // reversed direction
      expect(result!.speed).toBeCloseTo(300 * SPEED_INCREMENT);
      expect(result!.x).toBe(paddleFace + BALL_SIZE / 2); // repositioned outside paddle
    });

    it('returns null when ball is above paddle (miss)', () => {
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

  // PP.10
  describe('checkScore', () => {
    it('returns p2 when ball exits left boundary', () => {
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
