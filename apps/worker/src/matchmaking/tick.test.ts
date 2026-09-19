import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMatchmakingTick, TICK_INTERVAL, type TickQueue } from './tick.js';

function createSpyQueue(gameType: number, tierUsdc: number): TickQueue {
  return {
    gameType,
    tierUsdc,
    expireStale: vi.fn().mockResolvedValue(undefined),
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

  it('calls expireStale, tryMatch, updateStats for each queue', async () => {
    const q = createSpyQueue(0, 1_000_000);
    const tick = createMatchmakingTick({ queues: [q], intervalMs: 500 });
    tick.start();
    await vi.advanceTimersByTimeAsync(500);
    expect(q.expireStale).toHaveBeenCalledWith(0, 1_000_000);
    expect(q.tryMatch).toHaveBeenCalledWith(0, 1_000_000);
    expect(q.updateStats).toHaveBeenCalledWith(0, 1_000_000);
    tick.stop();
  });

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

  it('catches errors per queue without stopping', async () => {
    const q1: TickQueue = {
      gameType: 0,
      tierUsdc: 1_000_000,
      expireStale: vi.fn().mockRejectedValue(new Error('redis down')),
      tryMatch: vi.fn().mockResolvedValue(undefined),
      updateStats: vi.fn().mockResolvedValue(undefined),
    };
    const q2 = createSpyQueue(1, 5_000_000);
    const tick = createMatchmakingTick({ queues: [q1, q2], intervalMs: 500 });
    tick.start();
    await vi.advanceTimersByTimeAsync(500);
    expect(q2.tryMatch).toHaveBeenCalled();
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

// ── TICK_INTERVAL constant ───────────────────────────────────────────────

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
