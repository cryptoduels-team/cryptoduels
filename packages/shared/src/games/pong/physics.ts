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
 *
 * ### Tunnelling safety
 *
 * The ball is advanced in **sub-steps** (see `MAX_SUB_STEP_SIZE` below).  After
 * each sub-step the ball is checked against every wall **and** every paddle
 * listed in `opts.paddles`.  Because each sub-step displacement is shorter than
 * the paddle width (12 u), the ball cannot skip from one side of the face to
 * the other between checks — a collision is never silently missed.
 *
 * When `paddles` is omitted, paddle collision is NOT checked (only wall
 * collisions remain tunnelling-safe). All production callers (`step.ts`,
 * client loop) pass the paddle array to activate full swept collision;
 * omitting it is only useful for focused unit tests via
 * `checkPaddleCollision`.
 */

/* ----------------------------- Constants --------------------------------- */

export const FIELD_WIDTH = 800;
export const FIELD_HEIGHT = 500;
export const PADDLE_WIDTH = 12;
export const PADDLE_HEIGHT = 80;
export const PADDLE_MARGIN = 24;
export const BALL_SIZE = 10;
export const INITIAL_BALL_SPEED = 300; // game units per second
/** Default speed ceiling for `updateBall`/`checkPaddleCollision` when
 *  `opts.maxBallSpeed` is omitted. Pass `Infinity` (sudden death) explicitly —
 *  never rely on this default outside normal play. */
export const DEFAULT_MAX_BALL_SPEED = 700;
export const SPEED_INCREMENT = 1.06; // +6% per paddle hit
const MAX_BOUNCE_ANGLE = Math.PI / 3; // 60 degrees
export const MAX_PADDLE_SPEED = 600; // game units per second
export const POINTS_TO_WIN = 5;
export const GAME_DURATION_MS = 60_000;
export const SERVE_PAUSE_MS = 800;
export const SUDDEN_DEATH_MAX_MS = 180_000; // 3 minutes — extreme-case upper bound;
// reaching it signals a stuck game or abuse.  Winner must be decided by a
// verifiable VRF seed, never by a local random generator.

/* Sub-step parameters — keep ball motion tunnelling-safe.
 *
 * MAX_SUB_STEP_SIZE (4 game units) is smaller than the paddle width (12) so
 * that between any two positions the ball cannot have skipped past the paddle
 * face.  Empirically a 16 ms tick at MAX_BALL_SPEED (700) produces ~11.2 units
 * of displacement → at least 3 sub-steps.
 *
 * MAX_SUB_STEPS (200) bounds the loop even when speed exceeds the ceiling
 * (sudden death + overflow).  200 × 4 = 800 units per tick — fast enough to
 * span the entire field (800) without unbounded iteration.
 */
const MAX_SUB_STEP_SIZE = 4;
const MAX_SUB_STEPS = 200;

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
  /**
   * True while the game is frozen in resolution state (sudden-death cap
   * reached, no local RNG — winner is decided by the server/VRF).
   * Consumers may render a "waiting for result" message when this is true.
   */
  resolving?: boolean;
  /** Milliseconds elapsed in sudden death since the clock hit zero. */
  suddenDeathMs?: number;
}

/** A paddle description for tunnelling-safe sub-step collision checking. */
export interface PaddleDef {
  paddleY: number;
  side: 'left' | 'right';
}

/** Optional parameters for `updateBall` and `checkPaddleCollision`. */
export interface PongOptions {
  /**
   * Max ball speed used to clamp acceleration (normal play).  Pass `Infinity`
   * during sudden death so the ball can accelerate without cap.
   * Defaults to `DEFAULT_MAX_BALL_SPEED` (700) when omitted.
   */
  maxBallSpeed?: number;
  /**
   * Maximum number of sub-steps per tick.  Guard against overflow when
   * `speed` exceeds the ceiling.  Default 200.
   */
  maxSubSteps?: number;
  /**
   * Paddles to check against at each sub-step.  When provided the ball is
   * swept through the sub-steps so a collision cannot be silently skipped.
   * Omit to preserve the legacy pattern where the caller invokes
   * `checkPaddleCollision` separately (wall collisions remain tunnelling-safe).
   */
  paddles?: PaddleDef[];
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
    resolving: false,
    suddenDeathMs: 0,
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

/** Internal helper — the raw collision check without sub-stepping. */
function tryBouncePaddle(
  x: number,
  y: number,
  vx: number,
  spd: number,
  paddleY: number,
  side: 'left' | 'right',
  speedCeiling: number,
): BallState | null {
  const paddleX = side === 'left' ? PADDLE_MARGIN : FIELD_WIDTH - PADDLE_MARGIN;
  const halfH = PADDLE_HEIGHT / 2;
  const halfW = PADDLE_WIDTH / 2;

  // Ball edge nearest the paddle.
  const ballEdge = side === 'left' ? x - BALL_SIZE / 2 : x + BALL_SIZE / 2;
  const paddleFace = side === 'left' ? paddleX + halfW : paddleX - halfW;

  // Moving towards paddle and crossing its face.
  if (side === 'left' && (vx > 0 || ballEdge > paddleFace)) return null;
  if (side === 'right' && (vx < 0 || ballEdge < paddleFace)) return null;

  // Ball fully past the paddle's back edge — it is in the goal zone and must
  // score, not bounce (keeps `checkScore` reachable behind a missed paddle).
  if (side === 'left' && x < paddleX - halfW) return null;
  if (side === 'right' && x > paddleX + halfW) return null;

  // Y overlap — compare ball EDGES, not center, against the paddle extent so
  // a ball that visually touches the paddle tip cannot pass through it
  // (see MDN 2D collision detection, circle-vs-rect overlap). Touching edges
  // (zero overlap) do not bounce.
  if (y + BALL_SIZE / 2 <= paddleY - halfH || y - BALL_SIZE / 2 >= paddleY + halfH) return null;

  // Collision — calculate bounce. The raw offset can slightly exceed [-1, 1]
  // on edge hits (ball center up to half a ball outside the paddle extent);
  // clamp so the bounce angle never exceeds MAX_BOUNCE_ANGLE.
  const rawOffset = (y - paddleY) / halfH; // roughly -1 to 1
  const offset = Math.max(-1, Math.min(1, rawOffset));
  const angle = offset * MAX_BOUNCE_ANGLE;
  const newSpeed = Math.min(spd * SPEED_INCREMENT, speedCeiling);
  const dir = side === 'left' ? 1 : -1;

  return {
    x: side === 'left' ? paddleFace + BALL_SIZE / 2 : paddleFace - BALL_SIZE / 2,
    y,
    vx: dir * Math.cos(angle) * newSpeed,
    vy: Math.sin(angle) * newSpeed,
    speed: newSpeed,
  };
}

export function updateBall(ball: BallState, dtMs: number, opts?: PongOptions): BallState {
  const dt = dtMs / 1000;
  let spd = ball.speed;
  let { x, y, vx, vy } = ball;

  const maxSubSteps = opts?.maxSubSteps ?? MAX_SUB_STEPS;
  const maxStepSize = MAX_SUB_STEP_SIZE;
  const speedCeiling = opts?.maxBallSpeed ?? DEFAULT_MAX_BALL_SPEED;

  // Compute displacement magnitude for the full tick.
  const dx = vx * dt;
  const dy = vy * dt;
  const disp = Math.sqrt(dx * dx + dy * dy);

  // Derive sub-step count so each step is ≤ maxStepSize.
  // At least 1 step is always used.
  const nSubSteps =
    disp <= 0 ? 1 : Math.max(1, Math.min(Math.ceil(disp / maxStepSize), maxSubSteps));

  const subDt = dt / nSubSteps;

  // When the sub-step cap binds (extreme sudden-death speeds), scale the
  // velocity so each sub-step still moves at most `maxStepSize`. Otherwise
  // the swept paddle check could be skipped between sub-steps and the ball
  // would tunnel through a paddle.
  //
  // This is a safety guard, not an active simulation regime: it binds only
  // when speed > maxSubSteps × maxStepSize / dt (≈ 48,000 u/s at 60 Hz —
  // the normal-play ceiling is 700 and sudden death only approaches this
  // after ~1 minute of uninterrupted acceleration). Scaling preserves the
  // velocity direction (vx:vy ratio) and bounds per-tick displacement to
  // maxSubSteps × maxStepSize (800 u = one field span).
  const subDisp = disp * (subDt / dt);
  if (subDisp > maxStepSize) {
    const scale = maxStepSize / subDisp;
    vx *= scale;
    vy *= scale;
    spd *= scale;
  }

  for (let s = 0; s < nSubSteps; s++) {
    x += vx * subDt;
    y += vy * subDt;

    // ── Wall bounces ──────────────────────────────────────────────────
    if (y - BALL_SIZE / 2 <= 0) {
      y = BALL_SIZE / 2;
      vy = Math.abs(vy);
    }
    if (y + BALL_SIZE / 2 >= FIELD_HEIGHT) {
      y = FIELD_HEIGHT - BALL_SIZE / 2;
      vy = -Math.abs(vy);
    }

    // ── Paddle bounces (tunnelling-safe: one collision per paddle per
    // sub-step, ball then moves away so subsequent checks in this step
    // are harmless). ──────────────────────────────────────────────────
    for (const { paddleY, side } of opts?.paddles ?? []) {
      const bounced = tryBouncePaddle(x, y, vx, spd, paddleY, side, speedCeiling);
      if (bounced) {
        x = bounced.x;
        y = bounced.y;
        vx = bounced.vx;
        vy = bounced.vy;
        spd = bounced.speed;
      }
    }
  }

  return { x, y, vx, vy, speed: spd };
}

/**
 * Pure paddle collision check at a single position.
 *
 * When `updateBall` is called with `opts.paddles` this function is invoked
 * internally at each sub-step for tunnelling-safe sweeps.  Callers that
 * step manually can also invoke it directly.
 */
export function checkPaddleCollision(
  ball: BallState,
  paddleY: number,
  side: 'left' | 'right',
  opts?: PongOptions,
): BallState | null {
  const speedCeiling = opts?.maxBallSpeed ?? DEFAULT_MAX_BALL_SPEED;
  const bounced = tryBouncePaddle(ball.x, ball.y, ball.vx, ball.speed, paddleY, side, speedCeiling);
  return bounced;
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
  const r = rng();
  // Fail fast on a malformed random source: a NaN or out-of-range draw would
  // otherwise propagate NaN through vx/vy and silently corrupt every
  // downstream physics comparison (NaN comparisons are always false).
  if (!Number.isFinite(r) || r < 0 || r >= 1) {
    throw new RangeError(`resetBall: rng must return a finite value in [0, 1), got ${r}`);
  }
  const dir = serveTowards === 'left' ? -1 : 1;
  const angleVar = (r * 2 - 1) * SERVE_ANGLE_RANGE;

  return {
    x: FIELD_WIDTH / 2,
    y: FIELD_HEIGHT / 2,
    vx: dir * Math.cos(angleVar) * INITIAL_BALL_SPEED,
    vy: Math.sin(angleVar) * INITIAL_BALL_SPEED,
    speed: INITIAL_BALL_SPEED,
  };
}
