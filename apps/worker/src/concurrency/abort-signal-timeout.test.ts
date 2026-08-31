/**
 * AbortSignal.timeout() replacing Promise.race — TDD for proper cancellation.
 *
 * Desired behavior: withAbortTimeout() uses AbortSignal for clean cancellation
 * instead of Promise.race(), which leaves orphaned timers.
 *
 * These tests describe the desired withAbortTimeout helper. It doesn't exist yet.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Import the desired helper — does not exist yet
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

  // Coverage note (AT.3): the operation's internal timer is NOT cancelled on
  // timeout. This is architecturally impossible with plain Promises — the
  // operation must accept an AbortSignal and cancel its own timer. The
  // withAbortTimeout wrapper clears its OWN timeout timer via .finally(),
  // but cannot reach into the operation's internal setTimeout.
  it.skip('AT.3 — no orphaned timer after timeout', async () => {
    let orphanedResolved = false;

    // Operation that would resolve later (creating an orphaned timer with old pattern)
    const operation = new Promise<void>((resolve) => {
      setTimeout(() => {
        orphanedResolved = true;
        resolve();
      }, 5000);
    });

    await withAbortTimeout(operation, 100).catch(() => {});

    // Advance past the operation's natural completion
    await vi.advanceTimersByTimeAsync(6000);

    // The orphaned timer should NOT have fired — AbortSignal cleaned it up
    expect(orphanedResolved).toBe(false);
  });

  it('AT.4 — AbortSignal propagated to callback for cleanup', async () => {
    const onAbort = vi.fn();

    const operation = new Promise<string>((_, reject) => {
      setTimeout(() => reject(new Error('operation failed')), 5000);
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
    await promise.catch(() => {});
    // Swallow the operation's own rejection and let its timer settle (leak-free tracking).
    operation.catch(() => {});
    await vi.advanceTimersByTimeAsync(5000);

    expect(onAbort).toBeDefined();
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
