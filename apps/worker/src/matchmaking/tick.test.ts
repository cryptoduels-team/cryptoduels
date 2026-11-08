import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createMatchmakingTick,
  MAX_TICK_CONCURRENCY,
  TICK_INTERVAL,
  type TickQueue,
} from './tick.js';

function createSpyQueue(gameType: number, tierUsdc: number): TickQueue {
  return {
    gameType,
    tierUsdc,
    tryMatch: vi.fn().mockResolvedValue(undefined),
    updateStats: vi.fn().mockResolvedValue(undefined),
  };
}

describe('createMatchmakingTick', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // ── ExpireStale dedup removed (T2/S1) ─────────────────────────────────

  it('calls tryMatch exactly once per queue (expireStale dedup removed)', async () => {
    const q = createSpyQueue(0, 1_000_000);
    const tick = createMatchmakingTick({ queues: [q], intervalMs: 500 });
    tick.start();
    await vi.advanceTimersByTimeAsync(500);
    expect(q.tryMatch).toHaveBeenCalledTimes(1);
    tick.stop();
  });

  // ── Bounded concurrency (T2/S5) ──────────────────────────────────────

  it('bounded concurrency — peak in-flight > 1 and ≤ MAX_TICK_CONCURRENCY', async () => {
    let peak = 0;
    let current = 0;
    let totalCalled = 0;
    const resolveQueue: Array<() => void> = [];

    const makeQueue = (): TickQueue => ({
      gameType: 0,
      tierUsdc: 1_000_000,
      tryMatch: () => {
        totalCalled++;
        current++;
        peak = Math.max(peak, current);
        return new Promise<void>((resolve) => {
          resolveQueue.push(resolve);
        }).finally(() => {
          current--;
        });
      },
      updateStats: vi.fn().mockResolvedValue(undefined),
    });

    const queues: TickQueue[] = Array.from({ length: 36 }, () => makeQueue());

    const tick = createMatchmakingTick({ queues, intervalMs: 500 });
    tick.start();
    await vi.advanceTimersByTimeAsync(500);

    // p-limit should have started at most MAX_TICK_CONCURRENCY so far
    expect(current).toBeLessThanOrEqual(MAX_TICK_CONCURRENCY);
    // proves parallelism, not sequential
    expect(current).toBeGreaterThan(1);

    // p-limit's .then() callbacks run as microtasks — yield between batches
    // so the next fn() calls (which push new resolve functions) are visible.
    while (resolveQueue.length > 0) {
      const batch = [...resolveQueue];
      resolveQueue.length = 0;
      for (const r of batch) r();
      // Advance 0ms forces microtask processing so p-limit's .then() drains
      // the internal queue and calls the next batch of fn().
      await vi.advanceTimersByTimeAsync(0);
    }

    // All 36 queues were visited through tryMatch
    expect(totalCalled).toBe(36);
    expect(peak).toBeLessThanOrEqual(MAX_TICK_CONCURRENCY);
    expect(peak).toBeGreaterThan(1);

    tick.stop();
  });

  // ── Error isolation per queue (T2/S3 preserved) ──────────────────────

  it('a queue that rejects does not prevent other queues from being visited', async () => {
    const q1: TickQueue = {
      gameType: 0,
      tierUsdc: 1_000_000,
      tryMatch: vi.fn().mockRejectedValue(new Error('redis down')),
      updateStats: vi.fn().mockResolvedValue(undefined),
    };
    const q2 = createSpyQueue(1, 5_000_000);
    const tick = createMatchmakingTick({ queues: [q1, q2], intervalMs: 500 });
    tick.start();
    await vi.advanceTimersByTimeAsync(500);
    // q2's tryMatch should still be called despite q1's rejection
    expect(q2.tryMatch).toHaveBeenCalled();
    tick.stop();
  });

  // ── pubsubDegraded skip (T2/S3 preserved) ────────────────────────────

  it('with pubsubDegraded() true, tryMatch is NOT called for any queue', async () => {
    const q1 = createSpyQueue(0, 1_000_000);
    const q2 = createSpyQueue(1, 5_000_000);
    const tick = createMatchmakingTick({
      queues: [q1, q2],
      intervalMs: 500,
      pubsubDegraded: () => true,
    });
    tick.start();
    await vi.advanceTimersByTimeAsync(500);
    expect(q1.tryMatch).not.toHaveBeenCalled();
    expect(q2.tryMatch).not.toHaveBeenCalled();
    tick.stop();
  });

  // ── PRESERVE: all N queues visited (existing behaviour) ──────────────

  it('all N queues are visited on every tick', async () => {
    const queues = [
      createSpyQueue(0, 1_000_000),
      createSpyQueue(1, 5_000_000),
      createSpyQueue(2, 10_000_000),
    ];
    const tick = createMatchmakingTick({ queues, intervalMs: 500 });
    tick.start();
    await vi.advanceTimersByTimeAsync(500);
    queues.forEach((q) => {
      expect(q.tryMatch).toHaveBeenCalledOnce();
    });
    tick.stop();
  });

  // ── PRESERVE: existing behaviours ────────────────────────────────────

  it('processes multiple queues', async () => {
    const q1 = createSpyQueue(0, 1_000_000);
    const q2 = createSpyQueue(1, 5_000_000);
    const tick = createMatchmakingTick({ queues: [q1, q2], intervalMs: 500 });
    tick.start();
    await vi.advanceTimersByTimeAsync(500);
    expect(q1.tryMatch).toHaveBeenCalledOnce();
    expect(q2.tryMatch).toHaveBeenCalledOnce();
    tick.stop();
  });

  it('uses default 500ms interval', async () => {
    const q = createSpyQueue(0, 1_000_000);
    const tick = createMatchmakingTick({ queues: [q] });
    tick.start();
    await vi.advanceTimersByTimeAsync(499);
    expect(q.tryMatch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(q.tryMatch).toHaveBeenCalledOnce();
    tick.stop();
  });

  it('stop prevents further ticks', async () => {
    const q = createSpyQueue(0, 1_000_000);
    const tick = createMatchmakingTick({ queues: [q], intervalMs: 500 });
    tick.start();
    await vi.advanceTimersByTimeAsync(500);
    tick.stop();
    vi.clearAllTimers();
    await vi.advanceTimersByTimeAsync(1000);
    expect(q.tryMatch).toHaveBeenCalledOnce();
  });
});

// ── TICK_INTERVAL constant ─────────────────────────────────────────────

describe('TICK_INTERVAL constant', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('TICK_INTERVAL is exported and is a number', () => {
    expect(typeof TICK_INTERVAL).toBe('number');
  });

  it('TICK_INTERVAL equals 500', () => {
    expect(TICK_INTERVAL).toBe(500);
  });

  it('default intervalMs references TICK_INTERVAL (500ms)', async () => {
    const q = createSpyQueue(0, 1_000_000);
    // No intervalMs passed — should default to TICK_INTERVAL (500)
    const tick = createMatchmakingTick({ queues: [q] });
    tick.start();
    // At 499ms nothing should have fired
    await vi.advanceTimersByTimeAsync(499);
    expect(q.tryMatch).not.toHaveBeenCalled();
    // At 500ms the first tick should fire
    await vi.advanceTimersByTimeAsync(1);
    expect(q.tryMatch).toHaveBeenCalledOnce();
    tick.stop();
  });
});
