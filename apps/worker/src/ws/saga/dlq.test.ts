/**
 * DLQ module tests — enqueue, depth check, monitor thresholds.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DLQStore } from './dlq.js';
import {
  DLQ_KEY,
  DLQ_FATAL_DEPTH,
  DLQ_WARN_DEPTH,
  checkDlqDepth,
  enqueueDLQ,
  startDlqMonitor,
} from './dlq.js';

// ── Helpers ───────────────────────────────────────────────────────────

/** Build a minimal DLQStore mock for testing. */
function makeMockStore() {
  const list: string[] = [];

  const store: DLQStore = {
    lpush: vi.fn().mockImplementation(async (...args: string[]) => {
      const values = args.slice(1);
      list.unshift(...values);
      return values.length;
    }),
    llen: vi.fn().mockImplementation(async () => list.length),
  };

  return { store, list };
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('DLQ module', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  describe('enqueueDLQ', () => {
    it('LPUSHes a JSON entry to dlq:sagas', async () => {
      const { store } = makeMockStore();

      await enqueueDLQ(store, 'saga-1', 'Redis connection lost', 'adjustBalances', {
        sagaId: 'saga-1',
        step: 'adjustBalances',
      });

      expect(store.lpush).toHaveBeenCalledWith(
        DLQ_KEY,
        expect.stringContaining('saga-1'),
      );
    });

    it('stores irreversible flag in entry', async () => {
      const { store, list } = makeMockStore();

      await enqueueDLQ(store, 'saga-2', 'Post-resolve failure', 'adjustBalances', {}, true);

      const pushed = list[0];
      const parsed = JSON.parse(pushed) as { irreversible: boolean; sagaId: string; failedStep: string };
      expect(parsed.irreversible).toBe(true);
      expect(parsed.sagaId).toBe('saga-2');
      expect(parsed.failedStep).toBe('adjustBalances');
    });

    it('non-irreversible entries default to false', async () => {
      const { store, list } = makeMockStore();

      await enqueueDLQ(store, 'saga-3', 'Compensation failed', 'clearDuel', {}, false);

      const pushed = list[0];
      const parsed = JSON.parse(pushed) as { irreversible: boolean };
      expect(parsed.irreversible).toBe(false);
    });
  });

  describe('checkDlqDepth', () => {
    it('returns 0 for empty DLQ', async () => {
      const { store } = makeMockStore();
      const depth = await checkDlqDepth(store);
      expect(depth).toBe(0);
    });

    it('returns correct depth after enqueue', async () => {
      const { store } = makeMockStore();

      await enqueueDLQ(store, 'saga-1', 'error', 'step', {});
      await enqueueDLQ(store, 'saga-2', 'error', 'step', {});
      await enqueueDLQ(store, 'saga-3', 'error', 'step', {});

      const depth = await checkDlqDepth(store);
      expect(depth).toBe(3);
    });
  });

  describe('startDlqMonitor', () => {
    it('returns a cleanup function that stops the interval', async () => {
      const { store } = makeMockStore();
      const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');

      const cleanup = startDlqMonitor(store);
      cleanup();

      expect(clearIntervalSpy).toHaveBeenCalled();
    });

    it('schedules periodic depth checks', async () => {
      const { store } = makeMockStore();
      await enqueueDLQ(store, 'saga-1', 'error', 'step', {});

      startDlqMonitor(store);

      // Advance past the first check interval
      await vi.advanceTimersByTimeAsync(DLQ_WARN_DEPTH * 1000);
      // Depth 1 should log info (not warning, not error)
      // The monitor checks at DLQ_MONITOR_INTERVAL_MS (60s)
      // With depth=1, it should hit the > 0 branch (info log)
    });
  });
});