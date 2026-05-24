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

import { clampPaddleY } from '@cryptoduels/shared/src/games/pong/physics';
import type { PongStateSnapshot } from '@cryptoduels/shared/src/games/pong/types';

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
  return {
    snapshot: null,
    localPaddleY: initialLocalPaddleY,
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
 * Applies the input immediately to `localPaddleY` for same-frame visual
 * feedback (no wait for server echo).
 */
export function onLocalInput(
  state: PredictorState,
  targetY: number,
  nowMs: number,
): number {
  const seq = ++state.nextSeq;
  const clamped = clampPaddleY(targetY);

  if (state.buffer.length >= RING_CAPACITY) {
    state.buffer.shift();
    state.evictionCount += 1;
  }

  state.buffer.push({ seq, targetY: clamped, clientTimeMs: nowMs });
  state.localPaddleY = clamped;
  return seq;
}

// -- Reconciliation ----------------------------------------------------------

/**
 * Reconcile local prediction to a server snapshot.
 *
 * 1. Derives `ackSeq` from `snapshot.lastProcessedSequenceNumber[p1|p2]`.
 * 2. Drops all buffer entries with seq <= ackSeq (server has processed them).
 * 3. Recomputes `localPaddleY`:
 *    - If buffer is empty: adopts the server's authoritative paddle Y.
 *    - Otherwise: uses the last remaining entry's targetY (latest intent wins
 *      under target-Y semantics).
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
  while (state.buffer.length > 0 && state.buffer[0]!.seq <= ackSeq) {
    state.buffer.shift();
  }

  const serverY = mySide === 'left' ? snapshot.p1Y : snapshot.p2Y;

  if (state.buffer.length === 0) {
    state.localPaddleY = serverY;
  } else {
    // Latest unacked input wins — no time integration needed (target-Y semantics).
    state.localPaddleY = clampPaddleY(state.buffer[state.buffer.length - 1]!.targetY);
  }

  return state.localPaddleY;
}

// -- Read --------------------------------------------------------------------

/** Constant-time read of the predicted local paddle Y for the draw frame. */
export function getLocalPaddleY(state: PredictorState): number {
  return state.localPaddleY;
}
