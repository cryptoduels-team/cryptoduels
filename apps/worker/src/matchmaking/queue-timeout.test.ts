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

  // ── H3: onTimeout failure re-arm tests ────────────────────────────

  it('H3.1 — onTimeout failure re-arms the timeout (player not lost)', async () => {
    let callCount = 0;
    const onTimeout = vi.fn().mockImplementation(() => {
      callCount++;
      if (callCount === 1) return Promise.reject(new Error('first fail'));
      return Promise.resolve();
    });

    startQueueTimeout(PLAYER_A, onTimeout, 5_000);

    // First fire — fails, should re-arm
    await vi.advanceTimersByTimeAsync(5_000);
    expect(onTimeout).toHaveBeenCalledTimes(1);

    // Second fire — succeeds
    await vi.advanceTimersByTimeAsync(5_000);
    expect(onTimeout).toHaveBeenCalledTimes(2);
  });

  it('H3.2 — onTimeout success deletes the timeout correctly', async () => {
    const onTimeout = vi.fn().mockResolvedValue(undefined);

    startQueueTimeout(PLAYER_A, onTimeout, 5_000);
    await vi.advanceTimersByTimeAsync(5_000);

    expect(onTimeout).toHaveBeenCalledOnce();

    // A new startQueueTimeout should work (not blocked by idempotency)
    const onTimeout2 = vi.fn().mockResolvedValue(undefined);
    startQueueTimeout(PLAYER_A, onTimeout2, 5_000);
    await vi.advanceTimersByTimeAsync(5_000);

    expect(onTimeout2).toHaveBeenCalledOnce();
  });

  it('H3.3 — after 3 re-arm retries, gives up and cleans up', async () => {
    const onTimeout = vi.fn().mockRejectedValue(new Error('always fails'));

    startQueueTimeout(PLAYER_A, onTimeout, 5_000);

    // Fire 1 (initial, retry 0) -> fail -> re-arm (retry 1)
    await vi.advanceTimersByTimeAsync(5_000);
    expect(onTimeout).toHaveBeenCalledTimes(1);

    // Fire 2 (retry 1) -> fail -> re-arm (retry 2)
    await vi.advanceTimersByTimeAsync(5_000);
    expect(onTimeout).toHaveBeenCalledTimes(2);

    // Fire 3 (retry 2) -> fail -> re-arm exhausted (retry 3 >= MAX_REARM_RETRIES)
    await vi.advanceTimersByTimeAsync(5_000);
    expect(onTimeout).toHaveBeenCalledTimes(3);

    // No more fires — exhausted
    await vi.advanceTimersByTimeAsync(15_000);
    expect(onTimeout).toHaveBeenCalledTimes(3);

    // Slot is free — can start a new timeout
    const onTimeout2 = vi.fn().mockResolvedValue(undefined);
    startQueueTimeout(PLAYER_A, onTimeout2, 5_000);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(onTimeout2).toHaveBeenCalledOnce();
  });
});
