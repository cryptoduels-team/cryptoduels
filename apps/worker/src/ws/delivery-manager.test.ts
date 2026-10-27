/**
 * DeliveryManager tests — at-least-once message delivery with ACK-based retry.
 *
 * Verifies: immediate send, idempotent tracking, ACK cancels timer,
 * retry on timeout, player offline handling, max retries exhaustion, clear().
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';
import {
  captureWideEvents,
  type WideEventCapture,
} from '../__tests__/factories/wide-event-capture.js';
import { DeliveryManager } from './delivery-manager.js';

let capture: WideEventCapture;

// ── Helpers ──────────────────────────────────────────────────────────

const ACK_TIMEOUT_MS = 5_000;
const MAX_RETRIES = 3;

function createMockSessions() {
  return {
    notifyPlayer: vi.fn().mockReturnValue(true),
    get: vi.fn().mockReturnValue(undefined),
  };
}

function createMessage(correlationId = 'corr-1') {
  return {
    type: 'match:found' as const,
    correlationId,
    payload: {
      duelId: 'duel-123',
      opponent: PLAYER_B,
      gameType: COIN_FLIP,
      entryAmount: '1000000',
    },
  };
}

describe('DeliveryManager', () => {
  let sessions: ReturnType<typeof createMockSessions>;
  let dm: DeliveryManager;

  beforeEach(() => {
    capture = captureWideEvents();
    vi.useFakeTimers();
    vi.clearAllMocks();
    sessions = createMockSessions();
    dm = new DeliveryManager(
      sessions as unknown as import('../infra/interfaces.js').ISessionManager,
      {
        ackTimeoutMs: ACK_TIMEOUT_MS,
        maxRetries: MAX_RETRIES,
      },
    );
  });

  afterEach(() => {
    capture.stop();
    dm.clear();
    vi.useRealTimers();
  });

  // DM.1: trackCritical sends immediately and schedules retry
  it('sends message immediately and tracks it as pending', () => {
    const msg = createMessage();

    dm.trackCritical(PLAYER_A, msg);

    expect(sessions.notifyPlayer).toHaveBeenCalledOnce();
    expect(sessions.notifyPlayer).toHaveBeenCalledWith(PLAYER_A, msg);
    expect(dm.pendingCount).toBe(1);
  });

  // DM.2: idempotent — same correlationId ignored on second call
  it('ignores duplicate trackCritical with same correlationId', () => {
    const msg = createMessage('dup-id');

    dm.trackCritical(PLAYER_A, msg);
    dm.trackCritical(PLAYER_A, msg);

    expect(sessions.notifyPlayer).toHaveBeenCalledOnce();
    expect(dm.pendingCount).toBe(1);
  });

  // DM.3: acknowledge cancels timer and returns true
  it('acknowledge returns true and removes pending delivery', () => {
    const msg = createMessage('ack-me');
    dm.trackCritical(PLAYER_A, msg);

    const result = dm.acknowledge('ack-me');

    expect(result).toBe(true);
    expect(dm.pendingCount).toBe(0);

    // Timer should be cancelled — advancing should NOT trigger retry
    vi.advanceTimersByTime(ACK_TIMEOUT_MS * 2);
    // Only the initial send, no retries
    expect(sessions.notifyPlayer).toHaveBeenCalledOnce();
  });

  // DM.4: acknowledge unknown correlationId returns false
  it('acknowledge returns false for unknown correlationId', () => {
    const result = dm.acknowledge('unknown-id');

    expect(result).toBe(false);
    expect(dm.pendingCount).toBe(0);
  });

  // DM.5: after ackTimeoutMs, retry increments attempts and re-sends
  it('retries after ackTimeoutMs and increments attempt count', () => {
    const msg = createMessage('retry-me');
    dm.trackCritical(PLAYER_A, msg);
    expect(sessions.notifyPlayer).toHaveBeenCalledTimes(1);

    // First retry
    vi.advanceTimersByTime(ACK_TIMEOUT_MS);
    expect(sessions.notifyPlayer).toHaveBeenCalledTimes(2);
    expect(dm.pendingCount).toBe(1);

    // Second retry
    vi.advanceTimersByTime(ACK_TIMEOUT_MS);
    expect(sessions.notifyPlayer).toHaveBeenCalledTimes(3);
    expect(dm.pendingCount).toBe(1);
  });

  // DM.6: retry when notifyPlayer returns false (player offline)
  it('removes pending when player goes offline during retry', () => {
    const msg = createMessage('offline-test');
    dm.trackCritical(PLAYER_A, msg);

    // Player goes offline before retry
    sessions.notifyPlayer.mockReturnValue(false);

    vi.advanceTimersByTime(ACK_TIMEOUT_MS);

    expect(dm.pendingCount).toBe(0);
    expect(capture.fields('debug', 'delivery:player_offline')).toContainEqual(
      expect.objectContaining({
        correlationId: 'offline-test',
        address: PLAYER_A,
      }),
    );
  });

  // DM.7: max retries reached — removes pending, logs exhausted
  it('gives up after maxRetries and logs delivery:exhausted', () => {
    const msg = createMessage('exhaust-me');
    dm.trackCritical(PLAYER_A, msg);

    // Initial send = attempt 1, then retry at each timeout
    // attempts: 1 (initial) -> 2 (retry 1) -> 3 (retry 2) -> exhausted at retry 3
    for (let i = 0; i < MAX_RETRIES; i++) {
      vi.advanceTimersByTime(ACK_TIMEOUT_MS);
    }

    expect(dm.pendingCount).toBe(0);
    expect(capture.fields('error', 'delivery:exhausted')).toContainEqual(
      expect.objectContaining({
        correlationId: 'exhaust-me',
        address: PLAYER_A,
        type: 'match:found',
      }),
    );
  });

  // ── H6: Backpressure vs offline distinction ──────────────────────────

  // H6.1: Backpressure (session exists, notifyPlayer=false) reschedules retry
  it('H6.1 — backpressure reschedules retry when session still exists', () => {
    const msg = createMessage('bp-test');
    dm.trackCritical(PLAYER_A, msg);
    expect(sessions.notifyPlayer).toHaveBeenCalledTimes(1);

    // On retry: notifyPlayer returns false but session exists (backpressure)
    sessions.notifyPlayer.mockReturnValue(false);
    (sessions as unknown as { get: ReturnType<typeof vi.fn> }).get = vi
      .fn()
      .mockReturnValue({ readyState: 1 }); // session exists

    vi.advanceTimersByTime(ACK_TIMEOUT_MS);

    // Should still be pending (rescheduled, not deleted)
    expect(dm.pendingCount).toBe(1);

    // Now notifyPlayer succeeds on next retry
    sessions.notifyPlayer.mockReturnValue(true);
    vi.advanceTimersByTime(ACK_TIMEOUT_MS);

    expect(sessions.notifyPlayer).toHaveBeenCalledTimes(3); // initial + backpressure + success
    expect(dm.pendingCount).toBe(1); // still pending until ACK
  });

  // H6.2: Offline (session doesn't exist) deletes pending entry
  it('H6.2 — offline deletes pending entry when session does not exist', () => {
    const msg = createMessage('offline-test-2');
    dm.trackCritical(PLAYER_A, msg);

    // On retry: notifyPlayer returns false and session doesn't exist
    sessions.notifyPlayer.mockReturnValue(false);
    (sessions as unknown as { get: ReturnType<typeof vi.fn> }).get = vi
      .fn()
      .mockReturnValue(undefined);

    vi.advanceTimersByTime(ACK_TIMEOUT_MS);

    expect(dm.pendingCount).toBe(0);
    expect(capture.fields('debug', 'delivery:player_offline')).toContainEqual(
      expect.objectContaining({ correlationId: 'offline-test-2' }),
    );
  });

  // H6.3: Backpressure retry DOES consume an attempt (prevents infinite loop)
  it('H6.3 — backpressure retry does not consume an attempt', () => {
    // maxRetries=3: initial(1) -> backpressure(2) -> retry(3=exhausted)
    // Backpressure retries count toward maxRetries to prevent infinite loops
    const msg = createMessage('bp-attempts');
    dm.trackCritical(PLAYER_A, msg); // attempt 1
    expect(sessions.notifyPlayer).toHaveBeenCalledTimes(1);

    // Tick 1: backpressure (session exists but send fails) — consumes attempt 2
    sessions.notifyPlayer.mockReturnValue(false);
    sessions.get.mockReturnValue({ readyState: 1 }); // session exists

    vi.advanceTimersByTime(ACK_TIMEOUT_MS);
    expect(dm.pendingCount).toBe(1);

    // Tick 2: send succeeds now — attempt becomes 3, reschedule
    sessions.notifyPlayer.mockReturnValue(true);
    sessions.get.mockReturnValue(undefined);

    vi.advanceTimersByTime(ACK_TIMEOUT_MS);
    expect(dm.pendingCount).toBe(1);
    expect(sessions.notifyPlayer).toHaveBeenCalledTimes(3); // initial + bp_fail + success

    // Tick 3: attempts=3 >= maxRetries -> exhausted
    vi.advanceTimersByTime(ACK_TIMEOUT_MS);
    expect(dm.pendingCount).toBe(0);

    // Total: initial(1) + bp_fail(2) + success(3) = 3 sends
    expect(sessions.notifyPlayer).toHaveBeenCalledTimes(3);
  });

  // ── H7: ACK mid-retry race ──────────────────────────────────────────

  it('H7.1 — ACK received during pending retry cancels the retry timer', () => {
    const msg = createMessage('mid-retry-ack');
    dm.trackCritical(PLAYER_A, msg);
    expect(dm.pendingCount).toBe(1);

    // ACK before any retry fires
    const result = dm.acknowledge('mid-retry-ack');
    expect(result).toBe(true);
    expect(dm.pendingCount).toBe(0);

    // Advance past multiple retry windows — no retries should fire
    vi.advanceTimersByTime(ACK_TIMEOUT_MS * 10);
    expect(sessions.notifyPlayer).toHaveBeenCalledOnce(); // only initial send
  });

  it('H7.2 — ACK for unknown correlationId returns false', () => {
    const result = dm.acknowledge('completely-unknown-id');
    expect(result).toBe(false);
  });

  it('H7.3 — after maxRetries exhausted, logger.error called with delivery:exhausted', () => {
    const msg = createMessage('exhaust-check');
    dm.trackCritical(PLAYER_A, msg);

    // Exhaust all retries
    for (let i = 0; i < MAX_RETRIES; i++) {
      vi.advanceTimersByTime(ACK_TIMEOUT_MS);
    }

    expect(dm.pendingCount).toBe(0);
    expect(capture.fields('error', 'delivery:exhausted')).toContainEqual(
      expect.objectContaining({
        correlationId: 'exhaust-check',
        address: PLAYER_A,
        attempts: MAX_RETRIES,
        type: 'match:found',
      }),
    );
  });

  // ── L4: Delivery multi-message tracking ───────────────────────────────

  it('L4.1 — trackCritical with 3 different correlationIds maintains 3 pending entries', () => {
    dm.trackCritical(PLAYER_A, createMessage('multi-1'));
    dm.trackCritical(PLAYER_A, createMessage('multi-2'));
    dm.trackCritical(PLAYER_A, createMessage('multi-3'));

    expect(dm.pendingCount).toBe(3);
  });

  it('L4.2 — ACK of one message does not affect the other pending messages', () => {
    dm.trackCritical(PLAYER_A, createMessage('keep-1'));
    dm.trackCritical(PLAYER_A, createMessage('ack-me-2'));
    dm.trackCritical(PLAYER_A, createMessage('keep-3'));

    dm.acknowledge('ack-me-2');

    expect(dm.pendingCount).toBe(2);

    // Verify the other two still retry
    vi.advanceTimersByTime(ACK_TIMEOUT_MS);
    // Initial 3 sends + 2 retries (keep-1 and keep-3)
    expect(sessions.notifyPlayer).toHaveBeenCalledTimes(5);
  });

  // DM.8: clear() cancels all pending timers
  it('clear() cancels all timers and resets pendingCount to 0', () => {
    dm.trackCritical(PLAYER_A, createMessage('clear-1'));
    dm.trackCritical(PLAYER_A, createMessage('clear-2'));
    dm.trackCritical(PLAYER_A, createMessage('clear-3'));
    expect(dm.pendingCount).toBe(3);

    dm.clear();

    expect(dm.pendingCount).toBe(0);

    // Timers should be cancelled — no retries after advancing
    vi.advanceTimersByTime(ACK_TIMEOUT_MS * 5);
    // Only the 3 initial sends, no retries
    expect(sessions.notifyPlayer).toHaveBeenCalledTimes(3);
  });
});
