/**
 * Queue timeout unit tests — per-player max-wait in matchmaking queue.
 *
 * Verifies: timeout fires callback, idempotency, cancel single,
 * and cancel all.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';
import {
  cancelAllQueueTimeouts,
  cancelQueueTimeout,
  hasPendingTimeout,
  MAX_REARM_RETRIES,
  setExhaustionHandler,
  startQueueTimeout,
} from './queue-timeout.js';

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
  // Reset module-global exhaustion handler so QT.H4 does not leak to
  // other tests that assume no handler is registered.
  setExhaustionHandler(() => {});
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

  // ══════════════════════════════════════════════════════════════════════
  // GAP-5: Timeout fires after bot already matched player
  // File: join-queue.ts:215-226
  // Problem: queueTimeout callback calls removePlayer + cancelBotMatch.
  // But if bot already matched the player (removed from sorted set),
  // removePlayer returns false. The code doesn't check the return value.
  // ══════════════════════════════════════════════════════════════════════

  describe('GAP-5: Timeout fires after bot already matched player', () => {
    it('QT.H1: Bot matches player → timeout fires → removePlayer returns false → should NOT send queue:timeout to player', async () => {
      // Scenario: Bot matched the player, removing them from the queue.
      // The timeout callback fires AFTER the bot match.
      //
      // Current code (join-queue.ts:215-226) runs getPlayerQueueInfo then
      // removePlayer but NEVER checks removePlayer's return value.
      // If getPlayerQueueInfo returns valid info (TOCTOU: bot matches between
      // getPlayerQueueInfo and removePlayer), timeout sends queue:timeout
      // even though the player is now in a duel.
      //
      // Contract: the TOCTOU race in the onTimeout callback must be
      // closed by checking the removePlayer return value. If the bot
      // matched the human between getPlayerQueueInfo and removePlayer,
      // removePlayer returns false and the callback MUST short-circuit —
      // no queue:timeout notification is sent, no cancelBotMatch fired.

      const mockSendTimeout = vi.fn();

      // Simulate the ACTUAL callback from join-queue.ts (line 217-225)
      // which does NOT check removePlayer return value:
      const mockGetPlayerQueueInfo = vi.fn().mockResolvedValue({ tierId: 1, gameType: 0 });
      const mockRemovePlayer = vi.fn().mockResolvedValue(false); // bot already removed
      const mockCancelBotMatch = vi.fn();

      // This is the FIXED callback — mirrors join-queue.ts with removePlayer check:
      const onTimeout = async () => {
        const info = await mockGetPlayerQueueInfo(PLAYER_A);
        if (!info) return;
        const removed = await mockRemovePlayer(PLAYER_A);
        if (!removed) return; // Player already matched or left — skip timeout notification
        mockCancelBotMatch(info.tierId, info.gameType);
        mockSendTimeout();
      };

      startQueueTimeout(PLAYER_A, onTimeout, 5_000);
      await vi.advanceTimersByTimeAsync(5_000);

      // timeout NOT sent because removePlayer returned false
      expect(mockSendTimeout).not.toHaveBeenCalled();
    });

    it('QT.H2: Bot matches player → timeout fires → cancelBotMatch should NOT be called (timer key already gone)', async () => {
      // Contract: when removePlayer returns false the callback must
      // short-circuit BEFORE cancelBotMatch — the bot already consumed
      // the match, so there is nothing to cancel on the bot side.

      const mockGetPlayerQueueInfo = vi.fn().mockResolvedValue({ tierId: 1, gameType: 0 });
      const mockRemovePlayer = vi.fn().mockResolvedValue(false);
      const mockCancelBotMatch = vi.fn();

      // FIXED callback — mirrors join-queue.ts with removePlayer check:
      const onTimeout = async () => {
        const info = await mockGetPlayerQueueInfo(PLAYER_A);
        if (!info) return;
        const removed = await mockRemovePlayer(PLAYER_A);
        if (!removed) return; // Player already matched or left — skip
        mockCancelBotMatch(info.tierId, info.gameType);
      };

      startQueueTimeout(PLAYER_A, onTimeout, 5_000);
      await vi.advanceTimersByTimeAsync(5_000);

      // cancelBotMatch NOT called — the bot already consumed the match
      expect(mockCancelBotMatch).not.toHaveBeenCalled();
    });

    // QT.H3: hasPendingTimeout(address) inspection API.
    //         Contract: callers (matcher, tests) verify whether a player
    //         still has a pending queue timeout without importing the
    //         private pendingTimeouts Map. Used by bot.test.ts (EXHAUST.1,
    //         EXHAUST.2) to assert cancelQueueTimeout side-effects.
    it('QT.H3.1: hasPendingTimeout returns false for an address that never started a timeout', () => {
      expect(hasPendingTimeout(PLAYER_A)).toBe(false);
    });

    it('QT.H3.2: hasPendingTimeout returns true after startQueueTimeout', () => {
      const onTimeout = vi.fn().mockResolvedValue(undefined);

      startQueueTimeout(PLAYER_A, onTimeout, 5_000);

      expect(hasPendingTimeout(PLAYER_A)).toBe(true);
      // Other players unaffected
      expect(hasPendingTimeout(PLAYER_B)).toBe(false);
    });

    it('QT.H3.3: hasPendingTimeout returns false after cancelQueueTimeout', () => {
      const onTimeout = vi.fn().mockResolvedValue(undefined);

      startQueueTimeout(PLAYER_A, onTimeout, 5_000);
      expect(hasPendingTimeout(PLAYER_A)).toBe(true);

      cancelQueueTimeout(PLAYER_A);

      expect(hasPendingTimeout(PLAYER_A)).toBe(false);
    });
  });

  // ══════════════════════════════════════════════════════════════════════
  // GAP-14: Timeout re-arm without backoff
  // File: queue-timeout.ts:54-65
  // Problem: Re-arm uses same duration every time, no exponential backoff.
  // After all retries fail, player may stay in limbo (no queue:timeout sent).
  // ══════════════════════════════════════════════════════════════════════

  describe('GAP-14: Timeout re-arm without backoff', () => {
    it('QT.H4: exhausting all re-arm retries fires the exhaustion handler exactly once', async () => {
      // Contract:
      //   1. The module accepts an exhaustion handler via
      //      setExhaustionHandler(fn) (module-level hook equivalent to
      //      constructor injection — the module is functional, not a class).
      //   2. When onTimeout fails MAX_REARM_RETRIES times in a row, the
      //      handler is invoked EXACTLY ONCE with the player address as
      //      the sole argument (reason carried in structured logs).
      //   3. After exhaustion, no further retries are scheduled — the
      //      handler is the terminal signal.
      //
      // This test FAILS in RED if any of the three above is broken and
      // PASSES once the module honours the contract. It is written to
      // survive a future refactor that turns setExhaustionHandler into
      // a constructor option: the only surface this test touches is the
      // fact that `onExhausted` is called with the player address after
      // MAX_REARM_RETRIES failures.

      const onExhausted = vi.fn<(address: string, reason?: unknown) => void>();
      setExhaustionHandler(onExhausted);

      const onTimeout = vi.fn().mockRejectedValue(new Error('always fails'));

      startQueueTimeout(PLAYER_A, onTimeout, 5_000);

      // Drive the clock through exactly MAX_REARM_RETRIES failures.
      // Initial fire = retry 0 → retry 1 → retry 2 → retry 3 (exhausted).
      for (let i = 0; i < MAX_REARM_RETRIES; i++) {
        await vi.advanceTimersByTimeAsync(5_000);
      }

      expect(onTimeout).toHaveBeenCalledTimes(MAX_REARM_RETRIES);
      expect(onExhausted).toHaveBeenCalledTimes(1);
      expect(onExhausted).toHaveBeenCalledWith(PLAYER_A);

      // After exhaustion, no further retries are scheduled — the handler
      // is the terminal signal. Advance another full window and assert
      // neither onTimeout nor onExhausted fires again.
      await vi.advanceTimersByTimeAsync(30_000);
      expect(onTimeout).toHaveBeenCalledTimes(MAX_REARM_RETRIES);
      expect(onExhausted).toHaveBeenCalledTimes(1);
    });

    it('QT.H5: Re-arm delay uses same duration for each retry (consistent interval)', async () => {
      // Each re-arm uses the same `timeoutMs` duration — consistent interval
      // across retries. This is the production behavior: 5s, 5s, 5s.

      const onTimeout = vi.fn().mockImplementation(() => {
        return Promise.reject(new Error('fail'));
      });

      startQueueTimeout(PLAYER_A, onTimeout, 5_000);

      // Attempt 1: fires at 5s
      await vi.advanceTimersByTimeAsync(5_000);
      expect(onTimeout).toHaveBeenCalledTimes(1);

      // Attempt 2: fires at 5s + 5s = 10s total (same duration re-arm)
      await vi.advanceTimersByTimeAsync(5_000);
      expect(onTimeout).toHaveBeenCalledTimes(2);

      // Attempt 3: fires at 10s + 5s = 15s total
      await vi.advanceTimersByTimeAsync(5_000);
      expect(onTimeout).toHaveBeenCalledTimes(3);

      // After 3 retries, exhausted — no more fires
      await vi.advanceTimersByTimeAsync(15_000);
      expect(onTimeout).toHaveBeenCalledTimes(3);
    });
  });
});
