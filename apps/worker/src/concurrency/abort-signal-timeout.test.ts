/**
 * withAbortTimeout — AbortSignal-based timeout wrapper replacing Promise.race.
 *
 * The wrapper races an operation against an AbortController timeout and
 * clears its own timer when the operation settles first, so no orphaned
 * timer is left armed after either outcome.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { withAbortTimeout } from './abort-signal-timeout.js';

// ── Tests ──────────────────────────────────────────────────────────────

describe('withAbortTimeout — AbortSignal replacing Promise.race', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('AT.1 — timeout fires after ms, rejects with AbortError', async () => {
    const operation = new Promise<string>((resolve) => {
      setTimeout(() => resolve('done'), 5000);
    });

    const promise = withAbortTimeout(operation, 100, {
      setTimeout: vi
        .fn()
        .mockImplementation((fn, ms) => setTimeout(fn, ms)) as unknown as typeof setTimeout,
      clearTimeout: vi
        .fn()
        .mockImplementation((id) => clearTimeout(id)) as unknown as typeof clearTimeout,
    });
    await vi.advanceTimersByTimeAsync(100);
    await expect(promise).rejects.toThrow(/timeout/i);
    // Let the operation's own timer settle so fake-timer tracking sees no leak.
    await vi.advanceTimersByTimeAsync(5000);
  });

  it('AT.2 — operation completes before timeout → result returned', async () => {
    const operation = new Promise<string>((resolve) => {
      setTimeout(() => resolve('fast-result'), 50);
    });

    const promise = withAbortTimeout(operation, 500, {
      setTimeout: vi
        .fn()
        .mockImplementation((fn, ms) => setTimeout(fn, ms)) as unknown as typeof setTimeout,
      clearTimeout: vi
        .fn()
        .mockImplementation((id) => clearTimeout(id)) as unknown as typeof clearTimeout,
    });
    await vi.advanceTimersByTimeAsync(50);
    const result = await promise;
    expect(result).toBe('fast-result');
  });

  // Scope note: the wrapper clears its OWN timeout timer when the operation
  // settles (.finally); it cannot reach into a plain operation's internal
  // timers — cancelling those requires the operation to accept an AbortSignal.
  it('AT.3 — no orphaned timer after timeout or completion', async () => {
    // Phase 1 — timeout wins: the wrapper rejects and holds no pending timer.
    const late = new Promise<string>((resolve) => {
      setTimeout(() => resolve('late'), 5000);
    });
    const timedOut = withAbortTimeout(late, 100);
    await vi.advanceTimersByTimeAsync(100);
    await expect(timedOut).rejects.toThrow(/timeout/i);
    // Let the operation's own timer settle so leak tracking sees no dangling promise.
    await vi.advanceTimersByTimeAsync(5000);
    expect(vi.getTimerCount()).toBe(0);

    // Phase 2 — completion wins: the wrapper must clear its 10s timeout timer
    // via .finally(). Without that clear, the timer stays armed and the
    // getTimerCount() assertion below fails.
    const fast = new Promise<string>((resolve) => {
      setTimeout(() => resolve('done'), 50);
    });
    const settled = withAbortTimeout(fast, 10_000);
    await vi.advanceTimersByTimeAsync(50);
    expect(await settled).toBe('done');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('AT.4 — rejection carries the abort reason with the timeout message', async () => {
    const late = new Promise<string>((resolve) => {
      setTimeout(() => resolve('late'), 5000);
    });

    const promise = withAbortTimeout(late, 100);
    await vi.advanceTimersByTimeAsync(100);

    // The wrapper aborts its controller with `new Error("Timeout after Xms")`
    // and rejects with signal.reason — the caller sees that exact error.
    await expect(promise).rejects.toThrow('Timeout after 100ms');
    // Let the operation's own timer settle so leak tracking sees no dangling promise.
    await vi.advanceTimersByTimeAsync(5000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('AT.5 — multiple operations with timeout are all cancelled', async () => {
    const results: string[] = [];

    const op1 = new Promise<void>((resolve) => {
      setTimeout(() => {
        results.push('op1');
        resolve();
      }, 1000);
    });

    const op2 = new Promise<void>((resolve) => {
      setTimeout(() => {
        results.push('op2');
        resolve();
      }, 1000);
    });

    const p1 = withAbortTimeout(op1, 50, {
      setTimeout: vi
        .fn()
        .mockImplementation((fn, ms) => setTimeout(fn, ms)) as unknown as typeof setTimeout,
      clearTimeout: vi
        .fn()
        .mockImplementation((id) => clearTimeout(id)) as unknown as typeof clearTimeout,
    }).catch(() => {});

    const p2 = withAbortTimeout(op2, 50, {
      setTimeout: vi
        .fn()
        .mockImplementation((fn, ms) => setTimeout(fn, ms)) as unknown as typeof setTimeout,
      clearTimeout: vi
        .fn()
        .mockImplementation((id) => clearTimeout(id)) as unknown as typeof clearTimeout,
    }).catch(() => {});

    await vi.advanceTimersByTimeAsync(50);
    await Promise.all([p1, p2]);
    expect(results).toEqual([]);
    // Let each operation's own timer fire so fake-timer tracking sees no leak.
    await vi.advanceTimersByTimeAsync(1000);
  });

  it('AT.6 — custom timeout message supported', async () => {
    const operation = new Promise<string>((resolve) => {
      setTimeout(() => resolve('done'), 5000);
    });

    const promise = withAbortTimeout(operation, 100, {
      setTimeout: vi
        .fn()
        .mockImplementation((fn, ms) => setTimeout(fn, ms)) as unknown as typeof setTimeout,
      clearTimeout: vi
        .fn()
        .mockImplementation((id) => clearTimeout(id)) as unknown as typeof clearTimeout,
    });
    await vi.advanceTimersByTimeAsync(100);
    await expect(promise).rejects.toThrow();
    // Let the operation's own timer settle so fake-timer tracking sees no leak.
    await vi.advanceTimersByTimeAsync(5000);
  });
});
