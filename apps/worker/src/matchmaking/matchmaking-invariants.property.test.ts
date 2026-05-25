/**
 * Property-based invariant tests — operationalizes
 * docs/MATCHMAKING-CONSTITUTION.md §1 properties #1, #2, #3.
 *
 * INV-1 — Justicia FIFO: matched pair == oldest two in queue, in insertion order.
 *           Mutation kill: replace `queue.shift()` with `queue.pop()` in tryMatch.
 *
 * INV-2 — Atomicidad: total joins == queueDepth + duelCount (conservation),
 *         duelCount == 2 * matches, and concurrent tryMatch calls never
 *         produce overlapping matches.
 *           Mutation kill: remove `playerQueues.delete(p1.address)` in tryMatch
 *           OR replace `queue.shift(); queue.shift()` with non-atomic two-step.
 *
 * These properties are the executable constitution — any future change to
 * matchmaking that breaks one of them must be rejected.
 *
 * Sibling files (same invariant suite, split for 400 LoC limit):
 *   matchmaking-invariants-uniqueness.property.test.ts  — INV-3, INV-5
 *   matchmaking-invariants-determinism.property.test.ts — INV-Q10, INV-MP
 *   matchmaking-invariants-isolation.property.test.ts   — INV-BI, INV-Cancel, INV-Consent
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { MatchResult } from '../infra/interfaces.js';
import { MatchmakingQueue } from './queue.js';
import {
  arbGameType,
  arbTierId,
  arbUniqueAddrs,
} from './matchmaking-invariants-test-helpers.js';

// ─── INV-1: Justicia FIFO ─────────────────────────────────────────────

describe('INV-1 — Justicia FIFO (insertion order is match order)', () => {
  it('first two added are matched first, regardless of game/tier', async () => {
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
          const match = await q.tryMatch(tierId, gameType);
          expect(match).not.toBeNull();
          // biome-ignore lint/style/noNonNullAssertion: verified above
          expect(match!.player1.toLowerCase()).toBe(addresses[0].toLowerCase());
          // biome-ignore lint/style/noNonNullAssertion: verified above
          expect(match!.player2.toLowerCase()).toBe(addresses[1].toLowerCase());
        },
      ),
      { numRuns: 100 },
    );
  });

  it('repeated matches drain queue in strict pair-of-consecutive order', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbUniqueAddrs(4, 10),
        arbGameType,
        arbTierId,
        async (addresses, gameType, tierId) => {
          const even = addresses.length % 2 === 0
            ? addresses
            : addresses.slice(0, -1);
          if (even.length < 2) return;

          const q = new MatchmakingQueue();
          for (const addr of even) {
            await q.addPlayer(addr, tierId, gameType);
          }

          const matches: MatchResult[] = [];
          let m: MatchResult | null;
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

// ─── INV-2: Atomicidad ────────────────────────────────────────────────

describe('INV-2 — Atomicidad (conservation + non-overlapping concurrent matches)', () => {
  it('joins == 2 * matches + queueDepth + duelCount (conservation)', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbUniqueAddrs(2, 12),
        arbGameType,
        arbTierId,
        async (addresses, gameType, tierId) => {
          const q = new MatchmakingQueue();
          let joins = 0;
          for (const addr of addresses) {
            const r = await q.addPlayer(addr, tierId, gameType);
            if (r.success) joins++;
          }

          let matches = 0;
          while ((await q.tryMatch(tierId, gameType)) !== null) {
            matches++;
          }

          const queueDepth = await q.queueDepth(tierId, gameType);
          const duelCount = await q.getTotalInDuel();

          // Conservation: every successfully-joined player is in exactly
          // one bucket — still in queue, or matched into a duel.
          expect(joins).toBe(queueDepth + duelCount);
          // Every match removed exactly 2 players to duel state.
          expect(duelCount).toBe(2 * matches);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('N concurrent tryMatch on same queue produce non-overlapping pairs', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbUniqueAddrs(4, 8),
        arbGameType,
        arbTierId,
        async (addresses, gameType, tierId) => {
          const q = new MatchmakingQueue();
          for (const addr of addresses) {
            await q.addPlayer(addr, tierId, gameType);
          }

          // Fire concurrent tryMatch calls — atomic dequeue means each
          // player can appear in at most one resulting match.
          const results = await Promise.all(
            Array.from({ length: addresses.length }, () =>
              q.tryMatch(tierId, gameType),
            ),
          );

          const seen = new Set<string>();
          for (const m of results) {
            if (!m) continue;
            const p1 = m.player1.toLowerCase();
            const p2 = m.player2.toLowerCase();
            expect(seen.has(p1)).toBe(false);
            expect(seen.has(p2)).toBe(false);
            seen.add(p1);
            seen.add(p2);
          }
        },
      ),
      { numRuns: 50 },
    );
  });
});
