/**
 * Load test harness helpers for T29 — 20 concurrent Pong games 60s sustained.
 *
 * Deliberately NOT a test file (no `describe`/`it`). Exports factories and
 * measurement utilities consumed by load.test.ts.
 *
 * WHY a separate file:
 *   load.test.ts would exceed the 350 LoC hard limit without splitting. The
 *   harness is setup/measurement code that has no value as test assertions;
 *   separating it keeps each file in single-responsibility shape and makes
 *   the assertions readable in isolation.
 */

import { FIXED_DT_NS } from '@cryptoduels/shared/src/games/pong/constants.js';
import { vi } from 'vitest';
import type { AuthenticatedWebSocket } from '../../ws/types.js';
import type { PongGameManager } from './game-manager.js';
import type { PongLoop } from './loop.js';

// ---------------------------------------------------------------------------
// Fake monotonic clock — same pattern as integration.test.ts
// ---------------------------------------------------------------------------

export interface FakeClock {
  /** Current simulated nanoseconds since epoch. */
  now: () => bigint;
  /** Advance both the nanosecond counter and fake timer system by `ms`. */
  advanceMs: (ms: number) => void;
}

export function makeFakeClock(): FakeClock {
  let nowNs = 0n;
  return {
    now: () => nowNs,
    advanceMs: (ms: number) => {
      nowNs += BigInt(ms) * 1_000_000n;
      vi.advanceTimersByTime(ms);
    },
  };
}

// ---------------------------------------------------------------------------
// Mock WebSocket factory
// ---------------------------------------------------------------------------

/**
 * Minimal fake socket — satisfies the `AuthenticatedWebSocket` type requirement
 * for `handleInput` without creating a real socket. Anti-cheat only calls
 * `ws.close(code)` on violation; in load test simulations there are no
 * violations so the close path is not exercised.
 */
export function makeFakeWs(): AuthenticatedWebSocket {
  return {
    readyState: 1, // WebSocket.OPEN
    bufferedAmount: 0,
    send: () => undefined,
    close: () => undefined,
  } as unknown as AuthenticatedWebSocket;
}

// ---------------------------------------------------------------------------
// Game creation helpers
// ---------------------------------------------------------------------------

/** Generate a deterministic 0x address from an integer index. */
export function makeAddress(index: number): `0x${string}` {
  const hex = index.toString(16).padStart(40, '0');
  return `0x${hex}` as `0x${string}`;
}

export interface LoadGame {
  readonly duelId: bigint;
  readonly p1: `0x${string}`;
  readonly p2: `0x${string}`;
  readonly seed: number;
}

/**
 * Create N game descriptors. Each game gets unique duelId, p1/p2 addresses,
 * and a deterministic seed. The manager is NOT called here — this is just the
 * data bag passed to `manager.createGame`.
 */
export function makeGameDescriptors(count: number): LoadGame[] {
  return Array.from({ length: count }, (_, i) => ({
    duelId: BigInt(i + 1),
    p1: makeAddress(i * 2),
    p2: makeAddress(i * 2 + 1),
    seed: (i + 1) * 31337,
  }));
}

// ---------------------------------------------------------------------------
// Simulation driver
// ---------------------------------------------------------------------------

const WAKE_MS = 8; // matches PongLoop.WAKE_INTERVAL_MS

/**
 * Drive the fake clock + manager for `durationMs` simulated milliseconds.
 * Calls `advanceMs(WAKE_MS)` each step — mirrors the real setInterval(8) loop.
 *
 * Returns the total simulated steps executed by the PongLoop instance (used
 * for drift assertion).
 */
export function runSimulation(
  loop: PongLoop,
  clock: FakeClock,
  durationMs: number,
): { totalSteps: number; accumulatorResidueNs: bigint } {
  const wakes = durationMs / WAKE_MS;
  for (let i = 0; i < wakes; i++) {
    clock.advanceMs(WAKE_MS);
  }
  return {
    totalSteps: loop.totalSteps,
    accumulatorResidueNs: loop.accumulatorResidueNs,
  };
}

// ---------------------------------------------------------------------------
// Drift measurement
// ---------------------------------------------------------------------------

/**
 * Given the step count from a 60s simulation, compute how many milliseconds
 * the physics drifted from the ideal 3600 steps.
 *
 * 3600 steps × 16.666_667 ms/step = 60 000 ms exactly.
 */
export function computeDriftMs(totalSteps: number): number {
  const expectedSteps = 60 * 60; // 60s × 60Hz
  const stepDelta = Math.abs(totalSteps - expectedSteps);
  return (stepDelta * Number(FIXED_DT_NS)) / 1_000_000;
}

// ---------------------------------------------------------------------------
// JSON serialization timing
// ---------------------------------------------------------------------------

/**
 * Measure how long it takes the manager to run `broadcastSnapshots()` for
 * `gameCount` games for one second's worth of ticks (30 calls = 30Hz).
 *
 * Returns { medianMs, p99Ms } per call.
 */
export function measureSerializationMedianAndP99(
  manager: PongGameManager,
  samples = 30,
): { medianMs: number; p99Ms: number } {
  const timings: number[] = [];
  for (let i = 0; i < samples; i++) {
    const t0 = performance.now();
    manager.broadcastSnapshots();
    timings.push(performance.now() - t0);
  }
  timings.sort((a, b) => a - b);
  const medianMs = timings[Math.floor(timings.length / 2)] ?? 0;
  const p99Index = Math.ceil(timings.length * 0.99) - 1;
  const p99Ms = timings[Math.max(0, p99Index)] ?? 0;
  return { medianMs, p99Ms };
}

// ---------------------------------------------------------------------------
// Heap delta measurement
// ---------------------------------------------------------------------------

export interface HeapSnapshot {
  heapUsed: number;
}

export function captureHeap(): HeapSnapshot {
  return { heapUsed: process.memoryUsage().heapUsed };
}

export function heapDeltaMB(before: HeapSnapshot, after: HeapSnapshot): number {
  return (after.heapUsed - before.heapUsed) / (1024 * 1024);
}
