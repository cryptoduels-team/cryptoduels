import { cryptoRandomSignedFloat } from '@/shared/lib/random';

/** Pong physics engine — pure functions, no side effects.
 *
 * All dimensions are in game units (not pixels). The Canvas renderer
 * scales to actual pixel dimensions. This keeps physics frame-rate
 * independent and testable.
 */

/* ----------------------------- Constants --------------------------------- */

export const FIELD_WIDTH = 800;
export const FIELD_HEIGHT = 500;
export const PADDLE_WIDTH = 12;
export const PADDLE_HEIGHT = 80;
export const PADDLE_MARGIN = 24;
export const BALL_SIZE = 10;
export const INITIAL_BALL_SPEED = 300; // game units per second
const MAX_BALL_SPEED = 700;
export const SPEED_INCREMENT = 1.06; // +6% per paddle hit
const MAX_BOUNCE_ANGLE = Math.PI / 3; // 60 degrees
export const MAX_PADDLE_SPEED = 600; // game units per second
export const POINTS_TO_WIN = 5;
export const GAME_DURATION_MS = 60_000;
export const SERVE_PAUSE_MS = 800;
export const SUDDEN_DEATH_MAX_MS = 30_000;

/* ----------------------------- Types ------------------------------------- */

export interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
}

export interface PongState {
  ball: BallState;
  p1Y: number; // left paddle center Y
  p2Y: number; // right paddle center Y
  score: { p1: number; p2: number };
  serving: boolean;
  timeRemainingMs: number;
}

/* ----------------------------- Factory ----------------------------------- */

export function createInitialState(): PongState {
  return {
    ball: { x: FIELD_WIDTH / 2, y: FIELD_HEIGHT / 2, vx: 0, vy: 0, speed: INITIAL_BALL_SPEED },
    p1Y: FIELD_HEIGHT / 2,
    p2Y: FIELD_HEIGHT / 2,
    score: { p1: 0, p2: 0 },
    serving: true,
    timeRemainingMs: GAME_DURATION_MS,
  };
}

/* ----------------------------- Helpers ----------------------------------- */

export function clampPaddleY(y: number): number {
  const half = PADDLE_HEIGHT / 2;
  return Math.max(half, Math.min(FIELD_HEIGHT - half, y));
}

/* ----------------------------- Ball physics ------------------------------ */

export function updateBall(ball: BallState, dtMs: number): BallState {
  const dt = dtMs / 1000;
  const { vx, speed } = ball;
  let { x, y, vy } = ball;
  x += vx * dt;
  y += vy * dt;

  // Top/bottom wall bounce
  if (y - BALL_SIZE / 2 <= 0) {
    y = BALL_SIZE / 2;
    vy = Math.abs(vy);
  }
  if (y + BALL_SIZE / 2 >= FIELD_HEIGHT) {
    y = FIELD_HEIGHT - BALL_SIZE / 2;
    vy = -Math.abs(vy);
  }

  return { x, y, vx, vy, speed };
}

export function checkPaddleCollision(
  ball: BallState,
  paddleY: number,
  side: 'left' | 'right',
): BallState | null {
  const paddleX = side === 'left' ? PADDLE_MARGIN : FIELD_WIDTH - PADDLE_MARGIN;
  const halfH = PADDLE_HEIGHT / 2;
  const halfW = PADDLE_WIDTH / 2;

  // Ball edge nearest the paddle
  const ballEdge = side === 'left' ? ball.x - BALL_SIZE / 2 : ball.x + BALL_SIZE / 2;
  const paddleFace = side === 'left' ? paddleX + halfW : paddleX - halfW;

  // Must be moving towards paddle and crossing its face
  if (side === 'left' && (ball.vx > 0 || ballEdge > paddleFace)) return null;
  if (side === 'right' && (ball.vx < 0 || ballEdge < paddleFace)) return null;

  // Y overlap check
  if (ball.y < paddleY - halfH || ball.y > paddleY + halfH) return null;

  // Collision — calculate bounce
  const offset = (ball.y - paddleY) / halfH; // -1 to 1
  const angle = offset * MAX_BOUNCE_ANGLE;
  const newSpeed = Math.min(ball.speed * SPEED_INCREMENT, MAX_BALL_SPEED);
  const dir = side === 'left' ? 1 : -1;

  return {
    x: side === 'left' ? paddleFace + BALL_SIZE / 2 : paddleFace - BALL_SIZE / 2,
    y: ball.y,
    vx: dir * Math.cos(angle) * newSpeed,
    vy: Math.sin(angle) * newSpeed,
    speed: newSpeed,
  };
}

export function checkScore(ball: BallState): 'p1' | 'p2' | null {
  if (ball.x - BALL_SIZE / 2 <= 0) return 'p2';
  if (ball.x + BALL_SIZE / 2 >= FIELD_WIDTH) return 'p1';
  return null;
}

export function resetBall(serveTowards: 'left' | 'right'): BallState {
  const dir = serveTowards === 'left' ? -1 : 1;
  const angleVar = cryptoRandomSignedFloat() * 0.6;

  return {
    x: FIELD_WIDTH / 2,
    y: FIELD_HEIGHT / 2,
    vx: dir * Math.cos(angleVar) * INITIAL_BALL_SPEED,
    vy: Math.sin(angleVar) * INITIAL_BALL_SPEED,
    speed: INITIAL_BALL_SPEED,
  };
}
