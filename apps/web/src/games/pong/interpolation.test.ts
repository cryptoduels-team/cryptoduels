import { describe, expect, it } from 'vitest';
import {
  type BallSample,
  createBallInterpolator,
  interpolateBall,
  pushSample,
} from './interpolation';

function sample(overrides: Partial<BallSample> & { x: number; y: number }): BallSample {
  return { vx: 0, vy: 0, tick: 0, recvTimeMs: 0, ...overrides };
}

describe('createBallInterpolator', () => {
  it('starts empty', () => {
    const s = createBallInterpolator();
    expect(s.prev).toBeNull();
    expect(s.curr).toBeNull();
    expect(interpolateBall(s, 1000)).toBeNull();
  });
});

describe('pushSample + interpolateBall', () => {
  it('returns the first sample verbatim until a second arrives', () => {
    const s = createBallInterpolator();
    pushSample(s, sample({ x: 100, y: 200, recvTimeMs: 1000 }));
    expect(interpolateBall(s, 1000)).toEqual({ x: 100, y: 200 });
    expect(interpolateBall(s, 1100)).toEqual({ x: 100, y: 200 }); // clamp, no extrapolation
  });

  it('renders one snapshot behind: at curr.recv+interval alpha reaches 1', () => {
    const s = createBallInterpolator();
    // 30 Hz cadence → 33.33 ms interval; ball moving +100 u/s in x
    pushSample(s, sample({ x: 100, y: 0, vx: 100, recvTimeMs: 0 }));
    pushSample(s, sample({ x: 103.33, y: 0, vx: 100, recvTimeMs: 33.33 }));

    // Halfway through the next interval (now = curr.recv + interval/2)
    // → alpha 0.5 → x = 101.665
    const half = interpolateBall(s, 49.995);
    expect(half?.x).toBeCloseTo(101.665, 2);
    expect(half?.y).toBe(0);

    // One full interval after curr arrived → alpha clamped at 1 → curr position
    const full = interpolateBall(s, 66.66);
    expect(full?.x).toBeCloseTo(103.33, 2);
  });

  it('clamps alpha to [0,1] on dropped snapshots (freeze at curr, no extrapolation)', () => {
    const s = createBallInterpolator();
    pushSample(s, sample({ x: 0, y: 0, recvTimeMs: 0 }));
    pushSample(s, sample({ x: 10, y: 0, recvTimeMs: 33.33 }));

    // 5 intervals with no new snapshot → alpha would be 5 → clamp 1
    const stalled = interpolateBall(s, 200);
    expect(stalled?.x).toBe(10);
  });

  it('handles out-of-order/stale push (older recvTime than curr is ignored)', () => {
    const s = createBallInterpolator();
    pushSample(s, sample({ x: 0, y: 0, recvTimeMs: 100 }));
    pushSample(s, sample({ x: 10, y: 0, recvTimeMs: 133 }));
    pushSample(s, sample({ x: 999, y: 0, recvTimeMs: 50 })); // stale
    expect(s.curr?.x).toBe(10);
    expect(s.prev?.x).toBe(0);
  });

  it('interpolates y independently', () => {
    const s = createBallInterpolator();
    pushSample(s, sample({ x: 0, y: 0, recvTimeMs: 0 }));
    pushSample(s, sample({ x: 0, y: 100, recvTimeMs: 100 }));

    const half = interpolateBall(s, 150); // curr.recv(100) + interval(100)/2
    expect(half?.y).toBeCloseTo(50, 2);
  });
});
