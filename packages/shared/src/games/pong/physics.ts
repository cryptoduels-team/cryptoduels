/**
 * Pong physics — pure functions, no side effects, no runtime dependencies.
 *
 * Lives in `packages/shared/` because client (prediction) and server
 * (authoritative simulation) MUST execute byte-identical physics; any
 * divergence breaks the reconciliation contract. The shared package
 * convention disallows business logic, but the trade-off is acknowledged
 * in design §10 — physics here is functional pure math, not domain logic
 * (no I/O, no policy decisions, no money handling).
 *
 * Dimensions are in game units (not pixels). The Canvas renderer scales
 * to actual pixel dimensions. This keeps physics frame-rate independent
 * and deterministic across V8 / JavaScriptCore / Hermes.
 *
 * `resetBall` requires an explicit `rng: () => number` parameter — callers
 * inject `mulberry32(seed)` in production paths and a wrapper around the
 * browser CSPRNG in mock paths. The function never imports randomness
 * itself, so the same module loads in worker (Node) and web (browser)
 * without alias rewiring.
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

/** Angular variance applied to each serve (radians). */
const SERVE_ANGLE_RANGE = 0.6;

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

/**
 * Interpolate the paddle Y toward a target with a speed clamp.
 *
 * The server applies this every tick when consuming `pong:paddle_input`.
 * Target-Y semantics (design §5.3) make this idempotent under packet loss
 * and tolerant to reorder; the speed clamp is the anti-cheat surface —
 * a client claiming a full-field teleport gets the same gradual movement
 * a fair client would produce.
 *
 * Tolerance of 1.0 game unit avoids float ping-pong when the target is
 * effectively reached but floating-point can't represent equality.
 */
export function interpolatePaddle(currentY: number, targetY: number, dtMs: number): number {
  const diff = targetY - currentY;
  if (Math.abs(diff) < 1.0) return clampPaddleY(targetY);

  const dt = dtMs / 1000;
  const maxStep = MAX_PADDLE_SPEED * dt;
  const step = Math.sign(diff) * Math.min(Math.abs(diff), maxStep);
  return clampPaddleY(currentY + step);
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

/**
 * Reset the ball for a new serve.
 *
 * `rng()` must return a value in `[0, 1)` — production callers inject
 * `mulberry32(seed)`, mock callers wrap a CSPRNG. The signed angular
 * variance in `[-SERVE_ANGLE_RANGE, +SERVE_ANGLE_RANGE)` is derived
 * from `rng()` via `(2r - 1) * SERVE_ANGLE_RANGE`, preserving the
 * original distribution while removing the implicit `cryptoRandomSignedFloat`
 * import that broke cross-package portability.
 */
export function resetBall(serveTowards: 'left' | 'right', rng: () => number): BallState {
  const dir = serveTowards === 'left' ? -1 : 1;
  const angleVar = (rng() * 2 - 1) * SERVE_ANGLE_RANGE;

  return {
    x: FIELD_WIDTH / 2,
    y: FIELD_HEIGHT / 2,
    vx: dir * Math.cos(angleVar) * INITIAL_BALL_SPEED,
    vy: Math.sin(angleVar) * INITIAL_BALL_SPEED,
    speed: INITIAL_BALL_SPEED,
  };
}
