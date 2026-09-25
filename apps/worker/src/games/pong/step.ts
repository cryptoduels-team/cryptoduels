/**
 * Per-tick game step — the hot path extracted from `game-manager.ts` so the
 * manager file stays under the 400 LoC convention.
 *
 * `stepPongGame` is a pure function modulo the state mutation it performs
 * in place: it drains the input queues, advances physics, applies paddle
 * collisions, handles scoring and re-serve, ticks the clock, and signals
 * `points` / `time` / `sudden_death` ends via the `onEnd` callback. The
 * manager owns `rngByDuel` and the end-game lifecycle; this module just
 * receives the bound PRNG and the callback so it has no implicit deps on
 * the manager instance.
 *
 * Physics integration:
 *   - Normal play: `updateBall` + `checkPaddleCollision` with the default
 *     `DEFAULT_MAX_BALL_SPEED` (700) ceiling.
 *   - Sudden death: `updateBall(..., { maxBallSpeed: Infinity, paddles })`
 *     activates sub-stepping so collision detection is safe when the ball
 *     outruns the paddles (speed ceiling removed).
 */

import type { PongOptions } from '@cryptoduels/shared/src/games/pong/physics.js';
import {
  checkPaddleCollision,
  checkScore,
  POINTS_TO_WIN,
  resetBall,
  SUDDEN_DEATH_MAX_MS,
  updateBall,
} from '@cryptoduels/shared/src/games/pong/physics.js';
import { logger } from '../../logger.js';
import type { PongEndReason, PongGameState } from './types.js';

export type PongStepEndHandler = (winner: 'p1' | 'p2' | null, reason: PongEndReason) => void;

/**
 * Advance a single Pong game by `dtMs`. Mutates `state` in place. Calls
 * `onEnd` at most once per call when the game terminates (`points`,
 * `time`, or `sudden_death`) — the manager handles `forfeit` and `draw`
 * outside this loop.
 */
export function stepPongGame(
  state: PongGameState,
  dtMs: number,
  rng: () => number,
  onEnd: PongStepEndHandler,
): void {
  // Guard: do not step an already-ended game.
  if (state.status === 'ended') return;

  // 1. Drain input queues — apply latest target Y per player, log to replay.
  state.p1Y = applyQueuedInput(state, 1, dtMs);
  state.p2Y = applyQueuedInput(state, 2, dtMs);

  // 2. Advance physics.
  const isSuddenDeath = state.timeRemainingMs <= 0 && state.score.p1 === state.score.p2;

  let ballOpts: PongOptions | undefined;
  if (isSuddenDeath) {
    // Sudden death: remove the speed ceiling and use sub-stepping with paddles
    // so collision detection is safe when the ball outruns the paddles.
    ballOpts = {
      maxBallSpeed: Infinity,
      paddles: [
        { paddleY: state.p1Y, side: 'left' },
        { paddleY: state.p2Y, side: 'right' },
      ],
    };
  }

  let ball = updateBall(state.ball, dtMs, ballOpts);

  // 3. Paddle collisions — only one paddle can hit per tick (ball travels < paddle width).
  // In sub-stepping mode (sudden death), paddles are checked inside updateBall,
  // so skip the separate check.
  if (!isSuddenDeath) {
    const left = checkPaddleCollision(ball, state.p1Y, 'left');
    if (left) ball = left;
    else {
      const right = checkPaddleCollision(ball, state.p2Y, 'right');
      if (right) ball = right;
    }
  }

  state.ball = ball;

  // 4. Scoring.
  const scorer = checkScore(ball);
  if (scorer) {
    state.score[scorer] += 1;
    // Re-serve toward the player who was just scored on.
    const towards: 'left' | 'right' = scorer === 'p1' ? 'right' : 'left';
    state.ball = resetBall(towards, rng);
    state.serving = true;
    logger.info('pong:point_scored', {
      duelId: state.duelId,
      scorer,
      score: state.score,
    });

    // First-to-N win check.
    if (state.score[scorer] >= POINTS_TO_WIN) {
      onEnd(scorer, 'points');
      return;
    }
  }

  // 5. Timer countdown + time/sudden-death end.
  state.timeRemainingMs -= dtMs;
  if (state.timeRemainingMs <= 0) {
    if (state.score.p1 !== state.score.p2) {
      // Time expired with a non-tied score — award to the leader.
      state.timeRemainingMs = 0;
      const winner: 'p1' | 'p2' = state.score.p1 > state.score.p2 ? 'p1' : 'p2';
      onEnd(winner, 'time');
      return;
    }
    // Tied at clock-out → sudden death. Track elapsed overtime so the
    // SUDDEN_DEATH_MAX_MS cap is reachable (previously Math.max(0, …)
    // hid the condition; see Engram #5635).
    state.suddenDeathMs += dtMs;
    state.timeRemainingMs = 0;
    if (state.suddenDeathMs >= SUDDEN_DEATH_MAX_MS) {
      // Hard cap — the resolver routes through the VRF draw-seed flow.
      onEnd(null, 'sudden_death');
      return;
    }
  }

  state.tick += 1;
}

/**
 * Consume the per-player queue, interpolate toward the latest accepted
 * target, and append every accepted intent to the replay log. The
 * anti-cheat validator already clamped each entry; here we only smooth
 * the motion across the fixed timestep.
 *
 * When the queue is empty the paddle persists its last target (`p1TargetY` /
 * `p2TargetY`) and continues interpolating toward it every tick — this is the
 * Round 5 / Task 9 fix that restores the ~600 u/s speed required to keep
 * blocks physically possible under MAX_BALL_SPEED at 60°.
 */
export function applyQueuedInput(state: PongGameState, slot: 1 | 2, dtMs: number): number {
  const currentY = slot === 1 ? state.p1Y : state.p2Y;
  const queue = slot === 1 ? state.inputQueues.p1 : state.inputQueues.p2;

  if (queue.length === 0) {
    // Persistent target — continue interpolating toward the last accepted
    // intent.  The target stays clamped by the physics engine, so paddles
    // never exceed FIELD_HEIGHT even when the client sends out-of-bounds.
    const targetY = slot === 1 ? state.p1TargetY : state.p2TargetY;
    return interpolatePaddle(currentY, targetY, dtMs);
  }

  // Latest target wins (target-Y semantics, design §5.3 — intermediate
  // intents are idempotent under loss).  The replay log keeps ALL accepted
  // entries so the on-chain replay hash matches what the validator saw.
  const latest = queue[queue.length - 1];
  if (!latest) return currentY;

  for (const input of queue) {
    state.replayLog.push({
      tick: state.tick,
      playerSlot: input.playerSlot,
      sequenceNumber: input.sequenceNumber,
      paddleY: input.paddleY,
    });
  }
  if (slot === 1) state.lastProcessedSeq.p1 = latest.sequenceNumber;
  else state.lastProcessedSeq.p2 = latest.sequenceNumber;

  queue.length = 0; // Clear in place.
  if (slot === 1) state.p1TargetY = latest.paddleY;
  else state.p2TargetY = latest.paddleY;
  return interpolatePaddle(currentY, latest.paddleY, dtMs);
}

/**
 * Interpolate the paddle Y toward a target with a speed clamp.
 * Re-exported from physics for the game-manager's interpolation check.
 */
function interpolatePaddle(currentY: number, targetY: number, dtMs: number): number {
  const diff = targetY - currentY;
  if (Math.abs(diff) < 1.0) return clampPaddleY(targetY);

  const dt = dtMs / 1000;
  const maxStep = 600 * dt; // MAX_PADDLE_SPEED = 600 u/s
  const step = Math.sign(diff) * Math.min(Math.abs(diff), maxStep);
  return clampPaddleY(currentY + step);
}

/** Clamp paddle Y to the valid field range (half-paddle margin to field height). */
function clampPaddleY(y: number): number {
  const halfH = 40; // PADDLE_HEIGHT / 2 = 80 / 2
  return Math.max(halfH, Math.min(460, y)); // FIELD_HEIGHT - halfH = 500 - 40
}
