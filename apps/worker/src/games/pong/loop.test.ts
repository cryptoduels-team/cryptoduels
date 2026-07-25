/**
 * Loop drift assertion (REQ-P1) — 60 s simulated, drift ≤ 100 ms.
 *
 * The test injects a deterministic clock so we can exercise the accumulator
 * pattern without depending on real wall-clock noise. We advance the clock
 * by the wake interval each "tick" and verify that:
 *   - The number of physics steps matches the expected 60 Hz cadence.
 *   - The leftover accumulator residue at the end is below the per-step
 *     tolerance (1 FIXED_DT_NS — by definition the next wake would consume it).
 *
 * The drift budget is REQ-P1 (cumulative drift ≤ 100 ms over 60 s).
 */

import { FIXED_DT_NS } from '@cryptoduels/shared/src/games/pong/constants.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

import { PongGameManager } from './game-manager.js';
import { PongLoop } from './loop.js';

const WAKE_MS = 8;

function makeFakeClock(): { now: () => bigint; advanceMs: (ms: number) => void } {
  let nowNs = 0n;
  return {
    now: () => nowNs,
    advanceMs: (ms: number) => {
      nowNs += BigInt(ms) * 1_000_000n;
    },
  };
}

describe('PongLoop', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('LP.1: start/stop is idempotent and clears interval', () => {
    const manager = new PongGameManager();
    const stepSpy = vi.spyOn(manager, 'stepAllGames');
    const clock = makeFakeClock();
    const loop = new PongLoop(manager, clock.now);

    loop.start();
    loop.start(); // Re-entrant call must be a no-op.
    loop.stop();
    loop.stop();

    // No timers should remain queued.
    vi.advanceTimersByTime(1000);
    clock.advanceMs(1000);
    expect(stepSpy).not.toHaveBeenCalled();
  });

  it('LP.2: executes ≈ 60 steps per simulated second', () => {
    const manager = new PongGameManager();
    const stepSpy = vi.spyOn(manager, 'stepAllGames');
    const broadcastSpy = vi.spyOn(manager, 'broadcastSnapshots');
    const clock = makeFakeClock();
    const loop = new PongLoop(manager, clock.now);

    loop.start();
    // Drive 1 simulated second of wakes.
    for (let i = 0; i < 1000 / WAKE_MS; i++) {
      clock.advanceMs(WAKE_MS);
      vi.advanceTimersByTime(WAKE_MS);
    }
    loop.stop();

    // 1 s at 60 Hz = 60 steps. Allow ±1 for rounding at the boundary.
    expect(stepSpy.mock.calls.length).toBeGreaterThanOrEqual(59);
    expect(stepSpy.mock.calls.length).toBeLessThanOrEqual(60);
    expect(broadcastSpy).toHaveBeenCalled();
  });

  it('LP.3 (REQ-P1): cumulative drift over 60 s stays below 100 ms', () => {
    const manager = new PongGameManager();
    vi.spyOn(manager, 'stepAllGames').mockImplementation(() => {
      // No-op step — we're measuring scheduling drift, not physics work.
    });
    vi.spyOn(manager, 'broadcastSnapshots').mockImplementation(() => {
      // No-op broadcast — same rationale.
    });
    const clock = makeFakeClock();
    const loop = new PongLoop(manager, clock.now);

    loop.start();
    const simulatedSeconds = 60;
    const totalWakes = (simulatedSeconds * 1000) / WAKE_MS;
    for (let i = 0; i < totalWakes; i++) {
      clock.advanceMs(WAKE_MS);
      vi.advanceTimersByTime(WAKE_MS);
    }
    loop.stop();

    const expectedSteps = simulatedSeconds * 60; // 3600
    const stepDelta = Math.abs(loop.totalSteps - expectedSteps);
    // The accumulator residue is real elapsed time we haven't stepped yet —
    // by construction it is < FIXED_DT_NS at any moment.
    expect(loop.accumulatorResidueNs).toBeLessThan(FIXED_DT_NS);
    // Total step shortfall multiplied by step duration = drift in ms.
    const driftMs = (stepDelta * Number(FIXED_DT_NS)) / 1_000_000;
    expect(driftMs).toBeLessThanOrEqual(100);
  });

  it('LP.4: clamps a single huge wake (spiral-of-death guard, MAX_FRAME_NS=250ms)', () => {
    const manager = new PongGameManager();
    const stepSpy = vi.spyOn(manager, 'stepAllGames');
    vi.spyOn(manager, 'broadcastSnapshots').mockImplementation(() => {});
    const clock = makeFakeClock();
    const loop = new PongLoop(manager, clock.now);

    loop.start();
    // Simulate a 10 s pause (debugger / GC stall). Drive the timer past the
    // wake interval but advance the fake clock by a much larger amount.
    clock.advanceMs(10_000);
    vi.advanceTimersByTime(WAKE_MS);
    loop.stop();

    // 250 ms cap / 16.66 ms step = 15 steps maximum on the clamped wake.
    expect(stepSpy.mock.calls.length).toBeLessThanOrEqual(15);
    expect(stepSpy.mock.calls.length).toBeGreaterThan(0);
  });
});
