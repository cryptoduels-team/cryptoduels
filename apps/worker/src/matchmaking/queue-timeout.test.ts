/**
 * Queue timeout unit tests — per-player max-wait in matchmaking queue.
 *
 * Verifies: timeout fires callback, idempotency, cancel single,
 * and cancel all.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  startQueueTimeout,
  cancelQueueTimeout,
  cancelAllQueueTimeouts,
} from './queue-timeout.js';
import { PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
  },
}));

// ── Setup ──────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cancelAllQueueTimeouts();
  vi.useRealTimers();
});

// ── Tests ──────────────────────────────────────────────────────────────

describe('queue-timeout', () => {
  it('QT.1 — fires callback after timeoutMs', async () => {
    const onTimeout = vi.fn().mockResolvedValue(undefined);

    startQueueTimeout(PLAYER_A, onTimeout, 5_000);
    vi.advanceTimersByTime(5_000);

    // Allow microtask (the .catch chain) to flush
    await vi.advanceTimersByTimeAsync(0);

    expect(onTimeout).toHaveBeenCalledOnce();
  });

  it('QT.2 — idempotent: second call for same address is ignored', async () => {
    const cb1 = vi.fn().mockResolvedValue(undefined);
    const cb2 = vi.fn().mockResolvedValue(undefined);

    startQueueTimeout(PLAYER_A, cb1, 5_000);
    startQueueTimeout(PLAYER_A, cb2, 5_000);

    vi.advanceTimersByTime(5_000);
    await vi.advanceTimersByTimeAsync(0);

    expect(cb1).toHaveBeenCalledOnce();
    expect(cb2).not.toHaveBeenCalled();
  });

  it('QT.3 — cancelQueueTimeout prevents callback from firing', async () => {
    const onTimeout = vi.fn().mockResolvedValue(undefined);

    startQueueTimeout(PLAYER_A, onTimeout, 5_000);
    cancelQueueTimeout(PLAYER_A);

    vi.advanceTimersByTime(10_000);
    await vi.advanceTimersByTimeAsync(0);

    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('QT.4 — cancelAllQueueTimeouts clears all pending timers', async () => {
    const cbA = vi.fn().mockResolvedValue(undefined);
    const cbB = vi.fn().mockResolvedValue(undefined);

    startQueueTimeout(PLAYER_A, cbA, 5_000);
    startQueueTimeout(PLAYER_B, cbB, 5_000);
    cancelAllQueueTimeouts();

    vi.advanceTimersByTime(10_000);
    await vi.advanceTimersByTimeAsync(0);

    expect(cbA).not.toHaveBeenCalled();
    expect(cbB).not.toHaveBeenCalled();
  });
});
