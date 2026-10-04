/**
 * Per-tick game step — the hot path extracted from `game-manager.ts` so the
 * manager file stays under the enforced 400-line cap.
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
 *   - All modes (normal play and sudden death): the shared
 *     `advancePongTick` (packages/shared tick.ts) runs the swept sub-step
 *     collision, scoring, clock and sudden-death bookkeeping.
 *
 * Serve-pause parity (accepted design): the worker does NOT gate physics on
 * `serving` — after a score the re-served ball flies immediately and the
 * flag is informational (snapshot/UI). The 800 ms serve pause is a client
 * presentation concern owned by the mock loop (`usePongGameLoop`); in
 * production the client renders server snapshots, so no pause exists on
 * the wire path. Documented here so the asymmetry is not mistaken for a
 * drift bug (R3-parity-serve-pause).
 */

import { interpolatePaddle } from '@cryptoduels/shared/games/pong/physics';
import { advancePongTick } from '@cryptoduels/shared/games/pong/tick';
import { logger } from '../../logger.js';
import type { PongEndReason, PongGameState } from './types.js';

export type PongStepEndHandler = (winner: 'p1' | 'p2' | null, reason: PongEndReason) => void;

/** Discrete point callback — fires exactly once per scored goal. */
export type PongStepScoreHandler = (scorer: 'p1' | 'p2') => void;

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
  onScore?: PongStepScoreHandler,
): void {
  // Guard: do not step an already-ended game.
  if (state.status === 'ended') return;

  // 1. Drain input queues — apply latest target Y per player, log to replay.
  state.p1Y = applyQueuedInput(state, 1, dtMs);
  state.p2Y = applyQueuedInput(state, 2, dtMs);

  // 2. Shared tick: swept sub-step physics (paddle checks inside every
  // sub-step), scoring with re-serve, clock, sudden-death bookkeeping.
  // Identical to the client's tick — byte-identical contract.
  const result = advancePongTick(state, dtMs, rng);

  // 3. Point log (worker-only evidence stream) + discrete point event.
  //    The onScore callback emits `pong:score_update` to both participants
  //    exactly once per point (animation/sound anchor) — without it the
  //    message was a dead protocol path (schema + web handler existed,
  //    worker never sent).
  if (result.scored) {
    logger.info('pong:point_scored', {
      duelId: state.duelId,
      scorer: result.scored,
      score: state.score,
    });
    onScore?.(result.scored);
  }

  // 4. End signalling — `points` / `time` / `sudden_death`. The manager
  // handles `forfeit` / `draw` outside this loop.
  if (result.ended) {
    onEnd(result.ended.winner, result.ended.reason);
    return;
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
 * `p2TargetY`) and continues interpolating toward it every tick — the
 * persistent target keeps the ~600 u/s speed required to keep blocks
 * physically possible under MAX_BALL_SPEED at 60°.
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
