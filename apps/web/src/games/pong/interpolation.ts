/**
 * Ball snapshot interpolation — entity interpolation for the production Pong
 * renderer (Gaffer on Games, "Snapshot Interpolation").
 *
 * The worker broadcasts full-state snapshots at 30 Hz (`SNAPSHOT_EVERY_N_TICKS
 * = 2` at a 60 Hz tick). Rendering raw snapshot positions makes the ball jump
 * ~23 game units per snapshot at max speed (700 u/s) — wider than a paddle
 * (12 u) — so the ball visibly teleports through paddles even when the
 * authoritative physics is correct (production report: "la bola traspasa al
 * jugador").
 *
 * Canonical fix: render the ball one snapshot interval BEHIND arrival,
 * linearly interpolating between the last two received samples. The render
 * delay (≤ ~33 ms on cadence) is imperceptible for Pong and eliminates the
 * jumps entirely. Dropped snapshots (backpressure) degrade to a freeze at the
 * latest sample — never extrapolation, which could overshoot a paddle.
 *
 * Pure module: no refs, no React, unit-testable in isolation. The hook layer
 * owns clocking (performance.now) and writes the result into the render state.
 */

export interface BallSample {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Worker tick the sample was built from (diagnostic; monotonicity is
   *  already guaranteed by applySnapshot's guard before pushing). */
  tick: number;
  /** Local arrival time (performance.now) — the interpolation clock. */
  recvTimeMs: number;
}

export interface BallInterpolator {
  prev: BallSample | null;
  curr: BallSample | null;
}

export function createBallInterpolator(): BallInterpolator {
  return { prev: null, curr: null };
}

/**
 * Record a new snapshot sample. Stale arrivals (older than the current
 * sample — e.g. a reordered frame after reconnect) are ignored.
 */
export function pushSample(state: BallInterpolator, sample: BallSample): void {
  if (state.curr && sample.recvTimeMs < state.curr.recvTimeMs) return;
  state.prev = state.curr;
  state.curr = sample;
}

/**
 * Render position at `nowMs`, one snapshot interval behind the latest
 * arrival. Returns the current sample verbatim while fewer than two samples
 * exist. Alpha is clamped to [0, 1]: stalls freeze at the latest sample.
 */
export function interpolateBall(
  state: BallInterpolator,
  nowMs: number,
): { x: number; y: number } | null {
  const { prev, curr } = state;
  if (!curr) return null;
  if (!prev) return { x: curr.x, y: curr.y };

  const interval = curr.recvTimeMs - prev.recvTimeMs;
  if (interval <= 0) return { x: curr.x, y: curr.y };

  const alpha = Math.max(0, Math.min(1, (nowMs - curr.recvTimeMs) / interval));
  return {
    x: prev.x + (curr.x - prev.x) * alpha,
    y: prev.y + (curr.y - prev.y) * alpha,
  };
}
