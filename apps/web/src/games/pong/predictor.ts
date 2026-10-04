/**
 * Client-side prediction for the local player's paddle only.
 *
 * ADR-4: predicts ONLY the local player's paddle. Ball and opponent paddle
 * are adopted from server snapshots exclusively — no client physics.
 * This preserves the server-authoritative invariant: the client never decides
 * funds.
 *
 * ADR-5: eviction policy — when the ring buffer is full (64 entries), the
 * OLDEST unacked input is dropped and `evictionCount` incremented. Target-Y
 * semantics mean the latest entry always holds the visible truth; losing an
 * old in-flight entry cannot rewind the visible paddle. Logging is done by
 * the hook layer (not here) to avoid coupling telemetry to the pure module.
 */

import {
  clampPaddleY,
  interpolatePaddle,
  PADDLE_HEIGHT,
} from '@cryptoduels/shared/games/pong/physics';
import type { PongStateSnapshot } from '@cryptoduels/shared/games/pong/types';

// -- Types -------------------------------------------------------------------

export interface UnackedInput {
  readonly seq: number;
  readonly targetY: number;
  /** Stamp from the page's monotonic clock (`performance.now()`) — the same
   *  origin the hook's re-assertion age gate compares against. A wall-clock
   *  origin (`Date.now()`) or the server's `serverTimeMs` would silently
   *  break the gate (system clock jumps / cross-origin arithmetic). Tests
   *  may inject any monotonic synthetic values. */
  readonly clientTimeMs: number;
}

export interface PredictorState {
  /** Local paddle position derived from predicted inputs replayed atop snapshot. */
  localPaddleY: number;
  /** Latest local intent (clamped). The glide target for integrateLocalPaddle.
   *  Kept even after the input is acked: the server keeps gliding toward its
   *  persistent target, and so must the prediction (target-Y semantics). */
  lastTargetY: number;
  /** Last server-acked sequence number for this player. */
  lastAckedSeq: number;
  /** Monotonic local sequence counter. Never decreases. */
  nextSeq: number;
  /** Ring buffer of unacked inputs in strictly ascending seq order. */
  buffer: UnackedInput[];
  /** Diagnostic: how many evictions have fired (buffer was full on insert). */
  evictionCount: number;
}

// -- Constants ---------------------------------------------------------------

export const RING_CAPACITY = 64;

/**
 * Divergence beyond which reconcile hard-anchors the predicted base to the
 * authoritative server position. Below this threshold the divergence is
 * legitimate prediction lead (one RTT × MAX_PADDLE_SPEED ≈ 60–120 u) and
 * self-heals: both server and prediction glide toward the same clamped
 * target at the same speed, so the error closes on its own. Re-anchoring
 * inside that window resets the glide to the RTT-lagged server position at
 * every 30 Hz snapshot — the sawtooth "paddle moves in jerks" production
 * report (Gaffer on Games: snap only on large discontinuity, otherwise keep
 * the predicted trajectory running).
 */
export const RECONCILE_SNAP_THRESHOLD = PADDLE_HEIGHT * 1.5;

// -- Factory -----------------------------------------------------------------

export function createPredictor(initialLocalPaddleY: number): PredictorState {
  const clamped = clampPaddleY(initialLocalPaddleY);
  return {
    localPaddleY: clamped,
    lastTargetY: clamped,
    lastAckedSeq: 0,
    nextSeq: 0,
    buffer: [],
    evictionCount: 0,
  };
}

// -- Input stamping ----------------------------------------------------------

/**
 * Stamp a local paddle intent. Returns the assigned sequence number so the
 * caller can ship `pong:paddle_input { sequenceNumber, paddleY: targetY }`.
 *
 * Does NOT move `localPaddleY` — the server glides the paddle at
 * `MAX_PADDLE_SPEED` via `interpolatePaddle`, and an instant visual teleport
 * would place the paddle where the physical one is not yet (the ball then
 * visibly passes through it — production report). Prediction must run the
 * SAME simulation as the server: the glide happens per frame in
 * `integrateLocalPaddle` (Gaffer on Games, prediction = authoritative sim
 * replayed ahead of confirmation).
 */
export function onLocalInput(state: PredictorState, targetY: number, nowMs: number): number {
  const seq = ++state.nextSeq;
  const clamped = clampPaddleY(targetY);

  if (state.buffer.length >= RING_CAPACITY) {
    state.buffer.shift();
    state.evictionCount += 1;
  }

  state.buffer.push({ seq, targetY: clamped, clientTimeMs: nowMs });
  state.lastTargetY = clamped;
  return seq;
}

/**
 * Advance the predicted paddle one frame toward the latest intent using the
 * exact server interpolation (`interpolatePaddle`, same speed clamp).
 * Call once per rAF frame before drawing. Idempotent at the target.
 */
export function integrateLocalPaddle(state: PredictorState, dtMs: number): number {
  state.localPaddleY = interpolatePaddle(state.localPaddleY, state.lastTargetY, dtMs);
  return state.localPaddleY;
}

// -- Reconciliation ----------------------------------------------------------

/**
 * Reconcile local prediction to a server snapshot.
 *
 * 1. Derives `ackSeq` from `snapshot.lastProcessedSequenceNumber[p1|p2]`.
 * 2. Drops all buffer entries with seq <= ackSeq (server has processed them).
 * 3. ANCHORS `localPaddleY` to the server position ONLY when the divergence
 *    exceeds `RECONCILE_SNAP_THRESHOLD` (genuine desync). Within the
 *    threshold the divergence is prediction lead that self-heals via the
 *    shared glide, and the predicted trajectory keeps running untouched —
 *    per-snapshot hard anchoring produced the "paddle moves in jerks"
 *    production report (Gaffer on Games: snap only on large discontinuity).
 *    On a hard anchor, the FULL predicted state re-bases on authority:
 *    position AND glide target adopt the server position (Gaffer, Networked
 *    Physics: snap the full state on genuine desync). Keeping the stale
 *    `lastTargetY` would let the glide walk straight back out of the
 *    authoritative state — anchor/glide/anchor oscillation under lost
 *    inputs (native review WARNING: residual divergence never closed).
 *    The player's next input re-establishes intent: held keyboard
 *    re-dispatches at 30 Hz and any pointer movement sends a fresh target.
 *    Note on asymmetry: the same |divergence| can mean prediction LEAD
 *    (client ahead — expected under RTT, no anchor needed below threshold)
 *    or server LEAD (client missed inputs — a genuine desync that anchors
 *    at the same threshold). The symmetric |abs| check is intentional:
 *    both directions beyond the threshold mean the shared-glide model is
 *    broken and an authoritative reset is the only safe recovery.
 *
 * Returns the render position (the predicted base).
 */
export function reconcile(
  state: PredictorState,
  snapshot: PongStateSnapshot,
  mySide: 'left' | 'right',
): number {
  const ackSeq =
    mySide === 'left'
      ? snapshot.lastProcessedSequenceNumber.p1
      : snapshot.lastProcessedSequenceNumber.p2;

  state.lastAckedSeq = ackSeq;

  // Drop acked entries from the head (buffer is strictly monotonic by seq).
  while (state.buffer.length > 0 && state.buffer[0]?.seq <= ackSeq) {
    state.buffer.shift();
  }

  // Authoritative anchor: only on genuine desync. Within the threshold the
  // divergence is RTT prediction lead — the shared glide toward the same
  // clamped target closes it, and snapping here would drag the visual paddle
  // back to the lagged server position 30 times per second (production
  // report: "el movimiento va a tirones" — the paddle moves in jerks).
  const serverY = mySide === 'left' ? snapshot.p1Y : snapshot.p2Y;
  if (Math.abs(state.localPaddleY - serverY) > RECONCILE_SNAP_THRESHOLD) {
    // Full authoritative re-base: position AND intent (see JSDoc above).
    // Divergence closes at 0 and stays closed until new player input.
    state.localPaddleY = serverY;
    state.lastTargetY = serverY;
  }

  return state.localPaddleY;
}
