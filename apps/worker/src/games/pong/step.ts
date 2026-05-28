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
 * Why pull this out: at 60 Hz × `PONG_MAX_CONCURRENT_GAMES` the step is
 * called many times per second per worker; keeping it as a free function
 * lets us reason about it (and benchmark it) without the manager's `this`
 * context, and exhaustively unit-test the scoring branches without booting
 * the full manager.
 */

import {
  checkPaddleCollision,
  checkScore,
  interpolatePaddle,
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
  // 1. Drain input queues — apply latest target Y per player, log to replay.
  state.p1Y = applyQueuedInput(state, 1, dtMs);
  state.p2Y = applyQueuedInput(state, 2, dtMs);

  // 2. Advance physics.
  let ball = updateBall(state.ball, dtMs);

  // 3. Paddle collisions — only one paddle can hit per tick (ball travels < paddle width).
  const left = checkPaddleCollision(ball, state.p1Y, 'left');
  if (left) ball = left;
  else {
    const right = checkPaddleCollision(ball, state.p2Y, 'right');
    if (right) ball = right;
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
  state.timeRemainingMs = Math.max(0, state.timeRemainingMs - dtMs);
  if (state.timeRemainingMs <= 0) {
    if (state.score.p1 !== state.score.p2) {
      const winner: 'p1' | 'p2' = state.score.p1 > state.score.p2 ? 'p1' : 'p2';
      onEnd(winner, 'time');
      return;
    }
    // Tied at clock-out → sudden death; cap at `SUDDEN_DEATH_MAX_MS` past zero.
    if (state.timeRemainingMs <= -SUDDEN_DEATH_MAX_MS) {
      // Hard cap — `resolver.ts` (T17 / P2b) decides the deterministic winner.
      onEnd(null, 'sudden_death');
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
 * If the queue is empty, the paddle holds its current position (frozen
 * paddle when the player is disconnected — design §4.3).
 */
export function applyQueuedInput(state: PongGameState, slot: 1 | 2, dtMs: number): number {
  const queue = slot === 1 ? state.inputQueues.p1 : state.inputQueues.p2;
  if (queue.length === 0) {
    return slot === 1 ? state.p1Y : state.p2Y;
  }
  const currentY = slot === 1 ? state.p1Y : state.p2Y;
  // Latest target wins (target-Y semantics, design §5.3 — intermediate
  // intents are idempotent under loss). The replay log keeps ALL accepted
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
  return interpolatePaddle(currentY, latest.paddleY, dtMs);
}
