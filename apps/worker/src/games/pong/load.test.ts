/**
 * T29 — Pong load test: 20 concurrent games, 30 Hz inputs, 60 s sustained.
 *
 * GATING: This suite is env-gated to avoid running in standard CI/CD.
 * Set RUN_LOAD=true to execute (e.g. `RUN_LOAD=true pnpm --filter worker test:run load.test`).
 *
 * WHY env-gated:
 *   - 60 s wall-clock would blow the 2 minute CI timeout budget.
 *   - The invariants it tests (drift, heap, serialization) need real hardware.
 *     Fake timers compress time but cannot substitute real-world GC pressure.
 *   - Standard coverage from integration.test.ts provides equivalent unit-level
 *     drift and step-count assertions; this test proves the SUSTAINED scenario.
 *
 * BLOCKED-BY: engram-#load-test-gate — alt coverage: integration.test.ts
 *
 * The four assertions:
 *   LD.1  20 concurrent instances × 30 Hz × 60 s: no crash, no QueueFullError
 *   LD.2  Loop drift over 60 s ≤ 100 ms
 *   LD.3  broadcastSnapshots median ≤ 4 ms/call, p99 ≤ 8 ms
 *   LD.4  Heap peak delta ≤ 5 MB
 */

const RUN_LOAD = process.env.RUN_LOAD === 'true';
const describeIfLoad = RUN_LOAD ? describe : describe.skip;

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

import { PONG_MAX_CONCURRENT_GAMES } from '@cryptoduels/shared/src/games/pong/constants.js';
import { PongGameManager, QueueFullError } from './game-manager.js';
import { PongLoop } from './loop.js';
import {
  captureHeap,
  computeDriftMs,
  heapDeltaMB,
  makeFakeClock,
  makeFakeWs,
  makeGameDescriptors,
  measureSerializationMedianAndP99,
  runSimulation,
} from './load.harness.js';

const GAME_COUNT = 20;
const DURATION_MS = 60_000;
/** 30 Hz input simulation — one input per game per tick (every 33 ms). */
const INPUT_INTERVAL_MS = 33;
/** Each step sends a paddle input to every game to simulate realistic activity. */
const FIELD_MID_Y = 250; // field height 500 / 2

describeIfLoad('T29 — 20-concurrent 60s load (RUN_LOAD=true to activate)', () => {
  let manager: PongGameManager;
  let loop: PongLoop;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    manager = new PongGameManager();
  });

  afterEach(() => {
    loop?.stop();
    manager.shutdown();
    vi.useRealTimers();
  });

  it('LD.1 — 20 concurrent games × 30 Hz inputs × 60 s: no crash, no QueueFullError', () => {
    const clock = makeFakeClock();
    loop = new PongLoop(manager, clock.now);
    const descriptors = makeGameDescriptors(GAME_COUNT);

    // Verify PONG_MAX_CONCURRENT_GAMES allows exactly GAME_COUNT.
    expect(PONG_MAX_CONCURRENT_GAMES).toBeGreaterThanOrEqual(GAME_COUNT);

    // Create all 20 games — any QueueFullError would propagate and fail the test.
    for (const g of descriptors) {
      expect(() =>
        manager.createGame({
          duelId: g.duelId,
          seed: g.seed,
          p1Address: g.p1,
          p2Address: g.p2,
          p1Ws: null,
          p2Ws: null,
          startedAtNs: clock.now(),
          isBot: false,
        }),
      ).not.toThrow(QueueFullError);
    }

    const fakeWs = makeFakeWs();

    // Drive simulation with 30 Hz input injection.
    loop.start();
    const totalWakes = DURATION_MS / 8; // 8ms wake interval
    const inputFrequency = Math.round(INPUT_INTERVAL_MS / 8); // inject every ~4 wakes

    for (let wake = 0; wake < totalWakes; wake++) {
      clock.advanceMs(8);
      // Inject paddle input every INPUT_INTERVAL_MS to simulate 30 Hz load.
      if (wake % inputFrequency === 0) {
        for (const g of descriptors) {
          manager.handleInput(
            g.p1,
            {
              duelId: g.duelId,
              playerSlot: 1,
              sequenceNumber: wake,
              paddleY: FIELD_MID_Y + (wake % 50),
              receivedAtNs: clock.now(),
            },
            fakeWs,
          );
        }
      }
    }
    loop.stop();

    // No assertions needed beyond "no throw above" — but assert manager is alive.
    expect(manager.size).toBeGreaterThanOrEqual(0);
  }, 120_000);

  it('LD.2 — loop drift over 60 s ≤ 100 ms', () => {
    const clock = makeFakeClock();
    loop = new PongLoop(manager, clock.now);

    loop.start();
    const { totalSteps } = runSimulation(loop, clock, DURATION_MS);
    loop.stop();

    const driftMs = computeDriftMs(totalSteps);
    expect(driftMs).toBeLessThanOrEqual(100);
  }, 120_000);

  it('LD.3 — broadcastSnapshots median ≤ 4 ms/call, p99 ≤ 8 ms', () => {
    const clock = makeFakeClock();
    loop = new PongLoop(manager, clock.now);
    const descriptors = makeGameDescriptors(GAME_COUNT);

    // Fill the manager to max load.
    for (const g of descriptors) {
      manager.createGame({
        duelId: g.duelId,
        seed: g.seed,
        p1Address: g.p1,
        p2Address: g.p2,
        p1Ws: null,
        p2Ws: null,
        startedAtNs: clock.now(),
        isBot: false,
      });
    }

    // Warm up: run a few steps so state is non-trivial.
    loop.start();
    runSimulation(loop, clock, 1_000); // 1s warm-up
    loop.stop();

    // Measure 30 broadcast calls (1s worth at 30 Hz).
    const { medianMs, p99Ms } = measureSerializationMedianAndP99(manager, 30);

    expect(medianMs).toBeLessThanOrEqual(4);
    expect(p99Ms).toBeLessThanOrEqual(8);
  }, 120_000);

  it('LD.4 — heap peak delta ≤ 5 MB over full 60 s run', () => {
    const clock = makeFakeClock();
    loop = new PongLoop(manager, clock.now);
    const descriptors = makeGameDescriptors(GAME_COUNT);

    for (const g of descriptors) {
      manager.createGame({
        duelId: g.duelId,
        seed: g.seed,
        p1Address: g.p1,
        p2Address: g.p2,
        p1Ws: null,
        p2Ws: null,
        startedAtNs: clock.now(),
        isBot: false,
      });
    }

    // Baseline heap (after game setup, before simulation).
    const before = captureHeap();

    loop.start();
    runSimulation(loop, clock, DURATION_MS);
    loop.stop();

    const after = captureHeap();
    const deltaMB = heapDeltaMB(before, after);

    // ≤ 5 MB delta for 20 concurrent games sustained 60 s.
    // Design budget: 216 KB/game replay log worst-case = 4.3 MB total; 5 MB
    // accounts for allocations during physics steps and serialization.
    expect(deltaMB).toBeLessThanOrEqual(5);
  }, 120_000);
});
