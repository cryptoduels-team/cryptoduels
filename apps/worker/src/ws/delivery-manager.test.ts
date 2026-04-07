/**
 * DeliveryManager tests — at-least-once message delivery with ACK-based retry.
 *
 * Verifies: immediate send, idempotent tracking, ACK cancels timer,
 * retry on timeout, player offline handling, max retries exhaustion, clear().
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PLAYER_A } from '../__tests__/factories/constants.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

import { DeliveryManager } from './delivery-manager.js';
import { logger } from '../logger.js';

// ── Helpers ──────────────────────────────────────────────────────────

const ACK_TIMEOUT_MS = 5_000;
const MAX_RETRIES = 3;

function createMockSessions() {
  return {
    notifyPlayer: vi.fn().mockReturnValue(true),
  };
}

function createMessage(correlationId = 'corr-1') {
  return {
    type: 'match:found' as const,
    correlationId,
    payload: { duelId: 'duel-123' },
  };
}

describe('DeliveryManager', () => {
  let sessions: ReturnType<typeof createMockSessions>;
  let dm: DeliveryManager;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    sessions = createMockSessions();
    dm = new DeliveryManager(sessions as any, {
      ackTimeoutMs: ACK_TIMEOUT_MS,
      maxRetries: MAX_RETRIES,
    });
  });

  afterEach(() => {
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
    expect(logger.debug).toHaveBeenCalledWith(
      'delivery:player_offline',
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
    expect(logger.error).toHaveBeenCalledWith(
      'delivery:exhausted',
      expect.objectContaining({
        correlationId: 'exhaust-me',
        address: PLAYER_A,
        type: 'match:found',
      }),
    );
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
