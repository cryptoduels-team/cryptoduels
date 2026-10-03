/**
 * Shared per-tick Pong game advance — the single source of truth for the
 * simulation step that BOTH the authoritative worker (`apps/worker` step.ts)
 * and the web client (`usePongGameLoop`) execute. Extracted so the two
 * implementations cannot drift: physics, scoring, re-serve, clock and
 * sudden-death bookkeeping live here and nowhere else.
 *
 * Worker-specific concerns (input queue drain, replay log, bot inputs,
 * status guard, logging) stay in `step.ts`; client-specific concerns
 * (serve countdown, paddle input, rendering, resolution display) stay in
 * the client hook. Both call this function with their own rng.
 *
 * Mutates `state` in place (worker pattern) and returns what happened so
 * callers can log / end / render without this module knowing about
 * callbacks, canvases or RPC.
 *
 * Byte-identical contract: worker and client MUST pass the same state
 * slice and call this at the same tick rate, or the reconciliation
 * guarantee breaks.
 */

import {
  checkScore,
  POINTS_TO_WIN,
  resetBall,
  SUDDEN_DEATH_MAX_MS,
  updateBall,
} from './physics.js';

export type PongTickEndReason = 'points' | 'time' | 'sudden_death' | 'golden_goal';

/** The slice of game state this tick reads and mutates. */
export interface PongTickState {
  ball: import('./physics.js').BallState;
  p1Y: number;
  p2Y: number;
  score: { p1: number; p2: number };
  serving: boolean;
  timeRemainingMs: number;
  /** Milliseconds elapsed in sudden death since the clock hit zero.
   *  Optional in the client state shape (initialised to 0 on first use). */
  suddenDeathMs?: number;
}

export interface PongTickEnd {
  winner: 'p1' | 'p2' | null;
  reason: PongTickEndReason;
}

export interface PongTickResult {
  /** Non-null when a point was scored this tick (and the game did not end). */
  scored: 'p1' | 'p2' | null;
  /** Non-null when the game terminated this tick. */
  ended: PongTickEnd | null;
}

/**
 * Advance a Pong game by `dtMs`: swept sub-step ball physics (paddle
 * checks inside every sub-step — a ball crossing a paddle face or corner
 * mid-tick can never tunnel through), scoring with re-serve toward the
 * scored-on player, clock countdown, and sudden-death accumulation with
 * its hard cap. Sudden death removes the speed ceiling.
 *
 * `rng` is consumed only on a score (re-serve). Production callers inject
 * `mulberry32(seed)` (worker) or a CSPRNG wrapper (client mock).
 */
export function advancePongTick(
  state: PongTickState,
  dtMs: number,
  rng: () => number,
): PongTickResult {
  // Sudden death: clock out with a tied score — remove the speed ceiling;
  // the swept sub-step collision check stays active either way.
  const isSuddenDeath = state.timeRemainingMs <= 0 && state.score.p1 === state.score.p2;

  state.ball = updateBall(state.ball, dtMs, {
    ...(isSuddenDeath ? { maxBallSpeed: Infinity } : {}),
    paddles: [
      { paddleY: state.p1Y, side: 'left' },
      { paddleY: state.p2Y, side: 'right' },
    ],
  });

  // Scoring: first goal check, then re-serve toward the scored-on player.
  const scorer = checkScore(state.ball);
  if (scorer) {
    state.score[scorer] += 1;
    const towards: 'left' | 'right' = scorer === 'p1' ? 'right' : 'left';
    state.ball = resetBall(towards, rng);
    state.serving = true;

    // First-to-N win check.
    if (state.score[scorer] >= POINTS_TO_WIN) {
      return { scored: scorer, ended: { winner: scorer, reason: 'points' } };
    }

    // Sudden death is golden goal: the clock is out and this goal just
    // broke the tie, so the scorer wins NOW (standard sudden-victory
    // semantics — the game ends immediately when a goal is scored).
    // Without this, a sudden-death goal would leave the game alive for one
    // more tick and end through the 'time' path with a stale resolution UI.
    // The dedicated 'golden_goal' reason (instead of 'points') keeps
    // sudden-death wins distinguishable from regulation wins in the audit
    // log and the resolver's finalReason display.
    if (state.timeRemainingMs <= 0) {
      return { scored: scorer, ended: { winner: scorer, reason: 'golden_goal' } };
    }

    return { scored: scorer, ended: null };
  }

  // Clock countdown + time/sudden-death end.
  // NOTE (accepted design): on a scoring tick the early return above skips
  // the clock decrement, so the clock effectively pauses during that tick
  // (≤ POINTS_TO_WIN ticks of drift per match, authoritative-worker
  // semantics). Reordering clock-before-score would ripple through the
  // pinned sudden-death tests for a negligible drift — see ADR-0013 for the
  // related scaling decision.
  state.timeRemainingMs -= dtMs;
  if (state.timeRemainingMs <= 0) {
    if (state.score.p1 !== state.score.p2) {
      // Time expired with a non-tied score — award to the leader.
      state.timeRemainingMs = 0;
      const winner: 'p1' | 'p2' = state.score.p1 > state.score.p2 ? 'p1' : 'p2';
      return { scored: null, ended: { winner, reason: 'time' } };
    }
    // Tied at clock-out → sudden death. Track elapsed overtime so the
    // SUDDEN_DEATH_MAX_MS cap is reachable.
    state.suddenDeathMs = (state.suddenDeathMs ?? 0) + dtMs;
    state.timeRemainingMs = 0;
    if (state.suddenDeathMs >= SUDDEN_DEATH_MAX_MS) {
      // Hard cap — the resolver routes through the VRF draw-seed flow.
      return { scored: null, ended: { winner: null, reason: 'sudden_death' } };
    }
  }

  return { scored: null, ended: null };
}
