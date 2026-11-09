/**
 * Property-based invariants for DeliveryManager — §1 of `docs/constitutions/WS-SERVER-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 3 it() blocks.
 */

import type { ServerMessage } from '@cryptoduels/shared/types/message';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISessionManager } from '../infra/interfaces.js';
// Per T1: do NOT mock our own logger. Capture observable behaviour through the
// real logger via observeWideEvents instead of asserting on mock call shapes.
import { observeWideEvents, type WideEventRecord } from '../logger.js';
import { DeliveryManager } from './delivery-manager.js';

// ─── Helpers ──────────────────────────────────────────────────────────────

const PLAYER = '0x1111111111111111111111111111111111111111' as `0x${string}`;

function makeMessage(correlationId: string): ServerMessage & { correlationId: string } {
  return {
    type: 'match:found',
    correlationId,
    payload: {
      duelId: 'duel-prop',
      opponent: '0x2222222222222222222222222222222222222222' as `0x${string}`,
      gameType: 0,
      entryAmount: '1000000',
    },
  } as unknown as ServerMessage & { correlationId: string };
}

function makeSessions(opts: { online?: boolean } = {}): {
  sessions: ISessionManager;
  notifyPlayer: ReturnType<typeof vi.fn>;
} {
  const online = opts.online ?? true;
  const notifyPlayer = vi.fn().mockReturnValue(true);
  const sessions = {
    notifyPlayer,
    get: vi.fn().mockReturnValue(online ? { readyState: 1 } : undefined),
    register: vi.fn(),
    remove: vi.fn(),
    notifyPlayers: vi.fn(),
    onlineCount: 0,
    values: vi.fn(),
    entries: vi.fn(),
    closeAll: vi.fn(),
  } as unknown as ISessionManager;
  return { sessions, notifyPlayer };
}

describe('DeliveryManager · property-based invariants', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ─── INV-DeliveryAckCancelsRetry ──────────────────────────────────────
  //
  // For any tracked correlationId C, calling acknowledge(C) at time T:
  //   - returns true
  //   - decreases pendingCount by 1
  //   - guarantees no further notifyPlayer call for that C, regardless of how
  //     much time advances after T (timer is cleared, not rescheduled).
  //
  // Why it matters: ACK is the client's contract; missing the cancel would
  // double-deliver match:found / duel:resolved → UI shows phantom duels.

  it('INV-DeliveryAckCancelsRetry — ack cancels timer; no resends after ack', async () => {
    await fc.assert(
      fc.asyncProperty(
        // correlationId — minLength 1 to avoid empty-string sentinel collisions in pending Map.
        fc.string({ minLength: 1, maxLength: 16 }),
        // Number of timeouts to advance AFTER the ack (none should fire).
        fc.integer({ min: 1, max: 10 }),
        // ackTimeoutMs and maxRetries arbitrarily within bounds.
        fc.integer({ min: 100, max: 5000 }),
        fc.integer({ min: 1, max: 5 }),
        async (correlationId, postAckTicks, ackTimeoutMs, maxRetries) => {
          const { sessions, notifyPlayer } = makeSessions();
          const dm = new DeliveryManager(sessions, { ackTimeoutMs, maxRetries });

          dm.trackCritical(PLAYER, makeMessage(correlationId));

          // Sanity: tracking caused exactly one immediate send.
          expect(notifyPlayer).toHaveBeenCalledOnce();
          expect(dm.pendingCount).toBe(1);

          const result = dm.acknowledge(correlationId);

          // Invariant 1: ack acknowledged.
          expect(result).toBe(true);
          // Invariant 2: pending entry removed.
          expect(dm.pendingCount).toBe(0);

          // Advance time well past any retry window — no further sends must fire.
          await vi.advanceTimersByTimeAsync(ackTimeoutMs * postAckTicks);

          // Invariant 3: zero retries after ack.
          expect(notifyPlayer).toHaveBeenCalledOnce();

          dm.clear();
        },
      ),
      { numRuns: 20 },
    );
  });

  // ─── INV-DeliveryRetryBound ──────────────────────────────────────────
  //
  // For a tracked critical message that is NEVER ack'd and the player STAYS online:
  //   - notifyPlayer is invoked EXACTLY maxRetries times in total
  //     (1 initial + (maxRetries - 1) retries; on the maxRetries-th tick the SUT
  //     gives up and logs delivery:exhausted instead of resending — see
  //     delivery-manager.ts:103-112).
  //   - pendingCount === 0 after maxRetries timeouts.
  //   - delivery:exhausted error event emitted exactly once.
  //
  // Why it matters: unbounded retries would loop forever for a wedged client →
  // memory leak + log spam. The cap is the only thing that bounds the loop.
  // Strict equality (=== maxRetries) catches BOTH off-by-one regressions and a
  // dropped-retry-loop regression that would still pass under a loose `<=` bound.

  it('INV-DeliveryRetryBound — attempts === maxRetries; exhaustion logs+removes', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 16 }),
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 100, max: 2000 }),
        async (correlationId, maxRetries, ackTimeoutMs) => {
          // Capture real logger output (per T1). Reset between iterations.
          const wideEvents: WideEventRecord[] = [];
          const stopCapture = observeWideEvents((e) => wideEvents.push(e));

          const { sessions, notifyPlayer } = makeSessions();
          const dm = new DeliveryManager(sessions, { ackTimeoutMs, maxRetries });

          dm.trackCritical(PLAYER, makeMessage(correlationId));
          // Sanity: initial send happened (rules out vacuous pass).
          expect(notifyPlayer).toHaveBeenCalledOnce();

          // Advance through every retry window plus the exhaustion tick.
          for (let i = 0; i < maxRetries; i++) {
            await vi.advanceTimersByTimeAsync(ackTimeoutMs);
          }
          // The capture window ends with the behaviour under test: an assertion that
          // throws must not leak an observer into the next property iteration.
          stopCapture();

          // Invariant 1: pending cleared after exhaustion.
          expect(dm.pendingCount).toBe(0);

          // Invariant 2: total sends EQUAL maxRetries (initial + maxRetries-1 retries).
          // Strict equality catches off-by-one regressions in `attempts >= maxRetries`
          // AND catches a dropped-retry-loop regression that a loose `<=` bound would miss.
          expect(notifyPlayer.mock.calls.length).toBe(maxRetries);

          // Invariant 3: exhaustion path emitted exactly once.
          const exhaustedEvents = wideEvents.filter(
            (e) => e.level === 'error' && e.action === 'delivery:exhausted',
          );
          expect(exhaustedEvents).toHaveLength(1);

          dm.clear();
        },
      ),
      { numRuns: 20 },
    );
  });

  // ─── INV-DeliveryIdempotentTrack ──────────────────────────────────────
  //
  // For any correlationId C and any N ≥ 1 trackCritical(addr, msg{C}) calls:
  //   - notifyPlayer is invoked exactly ONCE during that batch (first call sends,
  //     remaining N-1 are short-circuited by the early-return on `pending.has(C)`).
  //   - pendingCount === 1 after the batch (single entry).
  //
  // Why it matters: the saga (and listener-driven processors) MAY emit the same
  // critical event multiple times under retry pressure; idempotency at the
  // delivery layer is the only thing preventing N-fold duplicate sends to a
  // single client.

  it('INV-DeliveryIdempotentTrack — N trackCritical(same C) → 1 send + 1 pending', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 16 }),
        // 2..6 duplicate calls (N=1 is the trivial case; we exercise dedup).
        fc.integer({ min: 2, max: 6 }),
        async (correlationId, n) => {
          const { sessions, notifyPlayer } = makeSessions();
          const dm = new DeliveryManager(sessions, { ackTimeoutMs: 500, maxRetries: 2 });

          for (let i = 0; i < n; i++) {
            dm.trackCritical(PLAYER, makeMessage(correlationId));
          }

          // Sanity: SUT exercised — at least one call to notifyPlayer happened.
          // (Rules out a no-op SUT that silently swallows trackCritical entirely;
          // the strict invariant below would also catch it but the sanity surfaces
          // the failure mode explicitly.)
          expect(notifyPlayer.mock.calls.length).toBeGreaterThan(0);

          // Invariant 1: only one immediate send across N tracks.
          expect(notifyPlayer).toHaveBeenCalledOnce();

          // Invariant 2: only one pending entry for that correlationId.
          expect(dm.pendingCount).toBe(1);

          dm.clear();
        },
      ),
      { numRuns: 20 },
    );
  });
});
