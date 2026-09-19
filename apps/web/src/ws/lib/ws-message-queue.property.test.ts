/**
 * Property-based invariants for WsMessageQueue — §4 of `docs/constitutions/MATCHMAKING-WS-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 3 it() blocks.
 *
 * Tests the pure queue functions extracted from `useWebSocket.ts`:
 *   - enqueue(queue, msg, expiresAt, maxSize)
 *   - evictExpired(queue, now)
 *   - prepareFlush(queue, now) → { fresh, expired }
 *
 * The hook owns the side effect of `ws.send(...)`; this module owns the
 * data-structure transitions. Property tests certify the transitions
 * preserve invariants under every combination of inputs.
 *
 * @security Backpressure (`accepted: false` on overflow) and TTL eviction
 *   together prevent two replay vectors: (a) infinite memory growth
 *   during a long disconnect (overflow drops new messages); (b) stale
 *   `match:found` from minutes ago firing after reconnect (TTL drops).
 */

import type { ClientMessage } from '@cryptoduels/shared/src/types/message';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_QUEUE,
  enqueue,
  evictExpired,
  prepareFlush,
  type WsMessageQueue,
} from './ws-message-queue';

// Arbitrary message — only `type` matters for the queue (it's structurally
// opaque to the queue logic). We pick a small set of valid types from the
// ClientMessage union so TypeScript is happy.
const arbClientMessage = fc.constantFrom<ClientMessage>(
  { type: 'queue:join', payload: { tier: 1 } },
  { type: 'queue:leave' },
  { type: 'ping' },
  { type: 'ack', correlationId: 'cid-1' },
);

const arbExpiresAt = fc.integer({ min: 0, max: 1_000_000 });
const arbMaxSize = fc.integer({ min: 1, max: 50 });

// Build an arbitrary queue snapshot (≤ maxSize entries).
function arbQueueAtMostSize(maxSize: number): fc.Arbitrary<WsMessageQueue> {
  return fc
    .array(
      fc.tuple(arbClientMessage, arbExpiresAt).map(([msg, expiresAt]) => ({ msg, expiresAt })),
      { minLength: 0, maxLength: maxSize },
    )
    .map((arr) => arr as WsMessageQueue);
}

describe('WsMessageQueue · property-based invariants', () => {
  // ─── INV-WsQueueRespectsMaxSize ───────────────────────────────────────
  //
  // For every queue, message, expiresAt and maxSize ≥ 1:
  //   - if queue.length < maxSize  → accepted=true,  result.queue.length = queue.length + 1
  //   - if queue.length >= maxSize → accepted=false, result.queue is original (same ref)
  //
  // Why it matters: backpressure is the contract — callers rely on
  // `accepted: false` to log/instrument drops. A regression that silently
  // expanded the queue past `maxSize` would leak memory under disconnect.

  it('INV-WsQueueRespectsMaxSize — enqueue honours maxSize boundary in both directions', () => {
    fc.assert(
      fc.property(
        arbMaxSize,
        arbClientMessage,
        arbExpiresAt,
        // Build queue with up to maxSize+5 to exercise both branches.
        fc.integer({ min: 0, max: 50 }),
        (maxSize, msg, expiresAt, baseLen) => {
          const initial = Array.from({ length: Math.min(baseLen, maxSize + 5) }, () => ({
            msg,
            expiresAt,
          })) as WsMessageQueue;
          const result = enqueue(initial, msg, expiresAt, maxSize);

          if (initial.length < maxSize) {
            expect(result.accepted).toBe(true);
            expect(result.queue.length).toBe(initial.length + 1);
            // FIFO append — last entry is the one we just added
            expect(result.queue[result.queue.length - 1]).toEqual({ msg, expiresAt });
          } else {
            expect(result.accepted).toBe(false);
            // Same reference — no copy when rejected (allocation savings)
            expect(result.queue).toBe(initial);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  // ─── INV-WsQueueEvictRemovesOnlyExpired ───────────────────────────────
  //
  // After `evictExpired(queue, now)`, the result contains EXACTLY the
  // entries with `expiresAt > now` (strict). The boundary `expiresAt === now`
  // is dropped — matches `Date.now()` semantics where reaching the deadline
  // means expired.
  //
  // Why it matters: `expiresAt === now` is a real edge case under fake
  // timers in tests. Treating it as fresh would leak a stale message that
  // should fire AFTER reconnect.

  it('INV-WsQueueEvictRemovesOnlyExpired — fresh = entries with expiresAt > now (strict)', () => {
    fc.assert(
      fc.property(
        arbMaxSize.chain((m) => arbQueueAtMostSize(m)),
        fc.integer({ min: 0, max: 1_000_000 }),
        (queue, now) => {
          const result = evictExpired(queue, now);
          // Every entry in result is fresh.
          for (const entry of result) {
            expect(entry.expiresAt).toBeGreaterThan(now);
          }
          // Every fresh entry from `queue` is in `result` (same order).
          const expectedFresh = queue.filter((e) => e.expiresAt > now);
          expect(result.length).toBe(expectedFresh.length);
          // Reference identity when nothing was evicted (allocation savings).
          if (expectedFresh.length === queue.length) {
            expect(result).toBe(queue);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  // ─── INV-WsQueueFlushPartitionsByTtl ──────────────────────────────────
  //
  // `prepareFlush(queue, now)` returns `{ fresh, expired }` such that:
  //   - fresh.length + expired.length === queue.length
  //   - for all e in fresh:   e.expiresAt > now
  //   - for all e in expired: e.expiresAt <= now
  //   - relative order preserved within each slice (FIFO)
  //
  // Why it matters: callers iterate `fresh` to call `ws.send(...)`. If a
  // bug ever swapped the slices, expired messages would be sent (replay
  // vector). If the partition were lossy, `fresh + expired < queue.length`
  // would mean silent drops that callers cannot detect.

  it('INV-WsQueueFlushPartitionsByTtl — fresh ∪ expired = queue, partitioned by ttl', () => {
    fc.assert(
      fc.property(
        arbMaxSize.chain((m) => arbQueueAtMostSize(m)),
        fc.integer({ min: 0, max: 1_000_000 }),
        (queue, now) => {
          const { fresh, expired } = prepareFlush(queue, now);

          // Lossless partition.
          expect(fresh.length + expired.length).toBe(queue.length);

          // Discriminator — strict on each side.
          for (const e of fresh) expect(e.expiresAt).toBeGreaterThan(now);
          for (const e of expired) expect(e.expiresAt).toBeLessThanOrEqual(now);

          // FIFO preservation: concatenating fresh-in-order and expired-in-order
          // must reproduce the original queue order WHEN partitioned by the
          // same predicate (we check by comparing per-slice extraction).
          const expectedFresh = queue.filter((e) => e.expiresAt > now);
          const expectedExpired = queue.filter((e) => e.expiresAt <= now);
          expect([...fresh]).toEqual(expectedFresh);
          expect([...expired]).toEqual(expectedExpired);
        },
      ),
      { numRuns: 100 },
    );

    // Boundary check at empty queue — defensive sanity, not strictly a property.
    expect(prepareFlush(EMPTY_QUEUE, 0)).toEqual({ fresh: [], expired: [] });
  });
});
