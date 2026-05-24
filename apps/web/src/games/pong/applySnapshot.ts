/**
 * Pure helper for applying a server snapshot to the production state.
 *
 * Encapsulates: tick-monotonicity guard, predictor reconciliation, and the
 * snapshot→PongState composition. Pure (no refs, no side effects) so the hook
 * stays focused on lifecycle and the helper can be unit-tested in isolation.
 *
 * @security Non-money path: composition is presentation-only; on-chain
 * settlement is authoritative.
 */

import type { PongState } from '@cryptoduels/shared/src/games/pong/physics';
import type { PongStateSnapshot } from '@cryptoduels/shared/src/games/pong/types';
import { reconcile, type PredictorState } from './predictor';

export interface ApplySnapshotResult {
  /** Fresh PongState ready to write into the render stateRef. */
  readonly state: PongState;
  /** Monotonic tick to remember for the next call's guard. */
  readonly nextTick: number;
}

export interface ApplySnapshotArgs {
  readonly snap: PongStateSnapshot;
  readonly predictor: PredictorState;
  readonly mySide: 'left' | 'right';
  readonly prevBallSpeed: number;
  readonly lastTick: number;
}

/**
 * Apply a snapshot if newer than the last accepted tick. Returns `null` when
 * the snapshot is stale (caller leaves the state untouched).
 */
export function applySnapshot(args: ApplySnapshotArgs): ApplySnapshotResult | null {
  const { snap, predictor, mySide, prevBallSpeed, lastTick } = args;
  if (snap.tick <= lastTick) return null;

  const localPaddleY = reconcile(predictor, snap, mySide);
  const isLeft = mySide === 'left';

  const state: PongState = {
    ball: { ...snap.ball, speed: prevBallSpeed },
    p1Y: isLeft ? localPaddleY : snap.p1Y,
    p2Y: isLeft ? snap.p2Y : localPaddleY,
    score: { ...snap.score },
    serving: snap.serving,
    timeRemainingMs: snap.timeRemainingMs,
  };

  return { state, nextTick: snap.tick };
}
