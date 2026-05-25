/**
 * Property-based invariant tests — INV-Q10 and INV-MP.
 *
 * INV-Q10 — Determinismo bajo timestamp collision: when two addPlayer calls
 *         resolve with identical Date.now(), the call order — not the timestamp
 *         tie-break — decides match order. No flakiness on fast CPUs.
 *           Mutation kill: sort queue by joinedAt instead of using insertion
 *           order (push), exposing tie-breaking ambiguity.
 *
 * INV-MP — Match post-conditions (consolidated): the side effects of a
 *         successful tryMatch are atomic and complete — p1 ≠ p2, both
 *         removed from queue, both registered in duel state. If any of
 *         these is broken, the property fails immediately on a single tryMatch.
 *           Mutation kill: skip `playerQueues.delete(p1.address)` OR skip
 *           `inDuel.set(p2, ...)` — the property catches partial post-conditions
 *           that fragmented assertions in INV-1/INV-2/INV-3 might miss.
 *
 * Part of the matchmaking invariant suite. See sibling files:
 *   matchmaking-invariants.property.test.ts             — INV-1, INV-2
 *   matchmaking-invariants-uniqueness.property.test.ts  — INV-3, INV-5
 *   matchmaking-invariants-isolation.property.test.ts   — INV-BI, INV-Cancel, INV-Consent
 */

import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatchmakingQueue } from './queue.js';
import {
  arbAddr,
  arbGameType,
  arbTierId,
  arbUniqueAddrs,
} from './matchmaking-invariants-test-helpers.js';

// ─── INV-Q10: Determinismo bajo timestamp collision ──────────────────

describe('INV-Q10 — FIFO determinism when Date.now() collides', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Freeze time so every addPlayer in this block stamps the same joinedAt
    vi.setSystemTime(new Date('2026-05-02T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('two players added at identical Date.now() match in call order', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbUniqueAddrs(2, 2),
        arbGameType,
        arbTierId,
        async (addresses, gameType, tierId) => {
          const [first, second] = addresses;
          const q = new MatchmakingQueue();

          await q.addPlayer(first, tierId, gameType);
          await q.addPlayer(second, tierId, gameType);

          // Both joinedAt are identical (frozen clock), but call order
          // must determine match order — not coin-flip, not address sort.
          const match = await q.tryMatch(tierId, gameType);
          expect(match).not.toBeNull();
          // biome-ignore lint/style/noNonNullAssertion: verified above
          expect(match!.player1.toLowerCase()).toBe(first.toLowerCase());
          // biome-ignore lint/style/noNonNullAssertion: verified above
          expect(match!.player2.toLowerCase()).toBe(second.toLowerCase());
        },
      ),
      { numRuns: 50 },
    );
  });

  it('N players with identical timestamps drain in pairs of insertion order', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbUniqueAddrs(4, 8),
        arbGameType,
        arbTierId,
        async (addresses, gameType, tierId) => {
          const even = addresses.length % 2 === 0
            ? addresses
            : addresses.slice(0, -1);
          if (even.length < 2) return;

          const q = new MatchmakingQueue();
          for (const addr of even) {
            // Clock is frozen — every joinedAt is identical
            await q.addPlayer(addr, tierId, gameType);
          }

          const matches: import('../infra/interfaces.js').MatchResult[] = [];
          let m: import('../infra/interfaces.js').MatchResult | null;
          // biome-ignore lint/suspicious/noAssignInExpressions: drain pattern
          while ((m = await q.tryMatch(tierId, gameType)) !== null) {
            matches.push(m);
          }

          for (let i = 0; i < matches.length; i++) {
            expect(matches[i].player1.toLowerCase()).toBe(
              even[2 * i].toLowerCase(),
            );
            expect(matches[i].player2.toLowerCase()).toBe(
              even[2 * i + 1].toLowerCase(),
            );
          }
        },
      ),
      { numRuns: 50 },
    );
  });
});

// ─── INV-MP: Match post-conditions consolidated ──────────────────────

describe('INV-MP — tryMatch post-conditions are atomic and complete', () => {
  it('after successful tryMatch: p1 != p2, both out of queue, both in duel — all hold simultaneously', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbUniqueAddrs(2, 8),
        arbGameType,
        arbTierId,
        async (addresses, gameType, tierId) => {
          const q = new MatchmakingQueue();
          for (const addr of addresses) {
            await q.addPlayer(addr, tierId, gameType);
          }

          const m = await q.tryMatch(tierId, gameType);
          expect(m).not.toBeNull();
          // biome-ignore lint/style/noNonNullAssertion: verified above
          const p1 = m!.player1;
          // biome-ignore lint/style/noNonNullAssertion: verified above
          const p2 = m!.player2;

          // 1. No self-match — addresses must differ
          expect(p1.toLowerCase()).not.toBe(p2.toLowerCase());

          // 2. Both removed from queue (atomic dequeue)
          expect(await q.isInQueue(p1)).toBe(false);
          expect(await q.isInQueue(p2)).toBe(false);

          // 3. Both registered in duel state (atomic enqueue to inDuel)
          expect(await q.isInDuel(p1)).toBe(true);
          expect(await q.isInDuel(p2)).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('tryMatch on empty/single-player bucket: state unchanged, returns null', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.option(arbAddr, { nil: undefined }),
        arbGameType,
        arbTierId,
        async (singletonOrNothing, gameType, tierId) => {
          const q = new MatchmakingQueue();
          if (singletonOrNothing !== undefined) {
            await q.addPlayer(singletonOrNothing, tierId, gameType);
          }

          const depthBefore = await q.queueDepth(tierId, gameType);
          const inQueueBefore = singletonOrNothing
            ? await q.isInQueue(singletonOrNothing)
            : null;

          const result = await q.tryMatch(tierId, gameType);

          // Match impossible — no side effects.
          expect(result).toBeNull();
          expect(await q.queueDepth(tierId, gameType)).toBe(depthBefore);
          if (singletonOrNothing !== undefined && inQueueBefore !== null) {
            expect(await q.isInQueue(singletonOrNothing)).toBe(inQueueBefore);
          }
        },
      ),
      { numRuns: 50 },
    );
  });
});
