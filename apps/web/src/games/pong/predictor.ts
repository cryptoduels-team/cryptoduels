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

import { clampPaddleY, interpolatePaddle } from '@cryptoduels/shared/games/pong/physics';
import type { PongStateSnapshot } from '@cryptoduels/shared/games/pong/types';

// -- Types -------------------------------------------------------------------

export interface UnackedInput {
  readonly seq: number;
  readonly targetY: number;
  /** Diagnostic: not used in reconcile logic. */
  readonly clientTimeMs: number;
}

export interface PredictorState {
  /** Last received server snapshot (ball, opponent paddle, score, time). */
  snapshot: PongStateSnapshot | null;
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

// -- Factory -----------------------------------------------------------------

export function createPredictor(initialLocalPaddleY: number): PredictorState {
  const clamped = clampPaddleY(initialLocalPaddleY);
  return {
    snapshot: null,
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
 * 3. ANCHORS `localPaddleY` to the server's authoritative paddle Y. The
 *    unacked latest intent stays as the glide target: the next
 *    `integrateLocalPaddle` frames replay the server's own glide toward it
 *    (same clamp), so the prediction converges with what the server will
 *    broadcast instead of outrunning it.
 *
 * Returns the new `localPaddleY`.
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
  state.snapshot = snapshot;

  // Drop acked entries from the head (buffer is strictly monotonic by seq).
  while (state.buffer.length > 0 && state.buffer[0]?.seq <= ackSeq) {
    state.buffer.shift();
  }

  // Authoritative anchor: the server position is the truth at snapshot time.
  // With unacked inputs the per-frame glide toward `lastTargetY` replays the
  // remaining server-side movement (target-Y semantics need no input replay).
  const serverY = mySide === 'left' ? snapshot.p1Y : snapshot.p2Y;
  state.localPaddleY = serverY;

  return state.localPaddleY;
}

// -- Read --------------------------------------------------------------------

/** Constant-time read of the predicted local paddle Y for the draw frame. */
export function getLocalPaddleY(state: PredictorState): number {
  return state.localPaddleY;
}
