/**
 * DLQ module tests — enqueue, depth check, monitor thresholds.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DLQStore } from './dlq.js';
import {
  checkDlqDepth,
  DLQ_KEY,
  DLQ_MONITOR_INTERVAL_MS,
  enqueueDLQ,
  startDlqMonitor,
} from './dlq.js';

// ── Mock logger (captures calls for assertion) ───────────────────────

const loggerMock = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}));

vi.mock('../../logger.js', () => ({
  logger: loggerMock,
  WideEvent: class {
    private fields: Record<string, unknown> = {};
    add(key: string, value: unknown) {
      this.fields[key] = value;
      return this;
    }
    emit(_level: string) {}
    debug() {
      this.emit('debug');
    }
    info() {
      this.emit('info');
    }
    warn() {
      this.emit('warn');
    }
    error() {
      this.emit('error');
    }
  },
}));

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
    vi.clearAllMocks();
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

      expect(store.lpush).toHaveBeenCalledWith(DLQ_KEY, expect.stringContaining('saga-1'));
    });

    it('stores irreversible flag in entry', async () => {
      const { store, list } = makeMockStore();

      await enqueueDLQ(store, 'saga-2', 'Post-resolve failure', 'adjustBalances', {}, true);

      const pushed = list[0];
      const parsed = JSON.parse(pushed) as {
        irreversible: boolean;
        sagaId: string;
        failedStep: string;
      };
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

    it('depth > 0 triggers warning log', async () => {
      const { store } = makeMockStore();
      await enqueueDLQ(store, 'saga-1', 'error', 'step', {});

      startDlqMonitor(store);

      await vi.advanceTimersByTimeAsync(DLQ_MONITOR_INTERVAL_MS);

      expect(loggerMock.warn).toHaveBeenCalledWith(
        'saga:dlq:has_entries',
        expect.objectContaining({ depth: 1 }),
      );
    });

    it('depth > DLQ_ERROR_DEPTH triggers error log', async () => {
      const { store } = makeMockStore();
      // Add 5 entries (depth > 3)
      for (let i = 1; i <= 5; i++) {
        await enqueueDLQ(store, `saga-${i}`, 'error', 'step', {});
      }

      startDlqMonitor(store);

      await vi.advanceTimersByTimeAsync(DLQ_MONITOR_INTERVAL_MS);

      expect(loggerMock.error).toHaveBeenCalledWith(
        'saga:dlq:high_depth',
        expect.objectContaining({ depth: 5 }),
      );
    });

    it('depth > DLQ_FATAL_DEPTH triggers fatal log', async () => {
      const { store } = makeMockStore();
      // Add 15 entries (depth > 10)
      for (let i = 1; i <= 15; i++) {
        await enqueueDLQ(store, `saga-${i}`, 'error', 'step', {});
      }

      startDlqMonitor(store);

      await vi.advanceTimersByTimeAsync(DLQ_MONITOR_INTERVAL_MS);

      expect(loggerMock.error).toHaveBeenCalledWith(
        'saga:dlq:critical_depth',
        expect.objectContaining({ depth: 15 }),
      );
    });

    it('empty DLQ (depth === 0) does not log', async () => {
      const { store } = makeMockStore();

      startDlqMonitor(store);

      await vi.advanceTimersByTimeAsync(DLQ_MONITOR_INTERVAL_MS);

      expect(loggerMock.warn).not.toHaveBeenCalled();
      expect(loggerMock.error).not.toHaveBeenCalled();
    });
  });
});
