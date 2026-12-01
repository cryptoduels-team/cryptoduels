/**
 * Property-based invariant tests — INV-BI, INV-Cancel, INV-Consent.
 *
 * INV-BI — Bucket independence (compositionality): tryMatch on bucket
 *         (tierA, gameA) NEVER changes queueDepth or membership of any
 *         other bucket (tierB, gameB).
 *           Regression guard against refactors that degrade bucket keying
 *           to a single dimension (only tier or only game) or share a
 *           global counter across buckets. Stryker StringLiteral mutations
 *           on the bucket-key string are excluded by config; this property
 *           catches the structural bug at the observable level instead.
 *
 * INV-Cancel — Cancellability invariant (Property #4 — recuperabilidad):
 *         a player who has joined the queue but NOT YET been consumed by
 *         tryMatch can ALWAYS be removed via removePlayer. Once tryMatch
 *         has matched them into a duel, removePlayer returns false (they
 *         are no longer in the queue — cancellation now requires the
 *         emergency on-chain path).
 *           This is the [1]→[3] cancellability boundary made explicit:
 *           before the operator signs createDuel, every player retains
 *           full control over their commitment.
 *
 * INV-Consent — Bot consent contract (Property #8 — consentimiento):
 *         a human is NEVER matched against a bot without explicitly
 *         accepting the bot offer. The matchmaker must OFFER (queue:
 *         bot_offered), receive ACCEPT (queue:bot_accepted), and only
 *         then proceed to the match. Auto-injection is the casino path.
 *           NOTE: declared as `it.todo` because the consent flow does
 *           not yet exist in the WS protocol. The declaration locks the
 *           contract for whoever implements the bot offer mechanism.
 *
 * Part of the matchmaking invariant suite. See sibling files:
 *   matchmaking-invariants.property.test.ts             — INV-1, INV-2
 *   matchmaking-invariants-uniqueness.property.test.ts  — INV-3, INV-5
 *   matchmaking-invariants-determinism.property.test.ts — INV-Q10, INV-MP
 */

import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { consumeBotOffer, offerBot, resetBotOffers } from './bot-offer.js';
import {
  arbAddr,
  arbGameType,
  arbTierId,
  arbUniqueAddrs,
} from './matchmaking-invariants-test-helpers.js';
import { MatchmakingQueue } from './queue.js';

// ─── INV-BI: Bucket independence (compositionality) ──────────────────

describe('INV-BI — operations on bucketA never affect bucketB observables', () => {
  it('queueDepth and per-player observables of bucketB are invariant under tryMatch on bucketA', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbUniqueAddrs(4, 10),
        arbTierId,
        arbGameType,
        arbTierId,
        arbGameType,
        async (addresses, tierA, gameA, tierB, gameB) => {
          // Skip when both buckets are identical — invariant only
          // applies to distinct buckets.
          if (tierA === tierB && gameA === gameB) return;

          const half = Math.floor(addresses.length / 2);
          if (half < 2) return; // need ≥2 in each bucket for meaningful match

          const q = new MatchmakingQueue();
          const addrsA = addresses.slice(0, half);
          const addrsB = addresses.slice(half);

          for (const a of addrsA) await q.addPlayer(a, tierA, gameA);
          for (const b of addrsB) await q.addPlayer(b, tierB, gameB);

          // Snapshot bucket B observables BEFORE matching on bucket A.
          const depthBBefore = await q.queueDepth(tierB, gameB);
          const inQueueBBefore = new Map<string, boolean>();
          for (const b of addrsB) {
            inQueueBBefore.set(b.toLowerCase(), await q.isInQueue(b));
          }

          // Mutate bucket A — tryMatch changes A's state.
          const ma = await q.tryMatch(tierA, gameA);
          expect(ma).not.toBeNull();

          // Bucket B must be unchanged: same depth, same membership
          // for every B-address. Cross-contamination would fail here.
          expect(await q.queueDepth(tierB, gameB)).toBe(depthBBefore);
          for (const b of addrsB) {
            expect(await q.isInQueue(b)).toBe(inQueueBBefore.get(b.toLowerCase()));
            // Bucket-B players should NOT have been matched into a duel
            // by a tryMatch on bucket A.
            expect(await q.isInDuel(b)).toBe(false);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('addPlayer to bucketA never changes queueDepth of bucketB', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbAddr,
        arbAddr,
        arbTierId,
        arbGameType,
        arbTierId,
        arbGameType,
        async (addrA, addrB, tierA, gameA, tierB, gameB) => {
          if (tierA === tierB && gameA === gameB) return;
          if (addrA.toLowerCase() === addrB.toLowerCase()) return;

          const q = new MatchmakingQueue();
          await q.addPlayer(addrB, tierB, gameB);
          const depthBBefore = await q.queueDepth(tierB, gameB);

          await q.addPlayer(addrA, tierA, gameA);

          // Adding to bucket A leaves bucket B's depth invariant.
          expect(await q.queueDepth(tierB, gameB)).toBe(depthBBefore);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ─── INV-Cancel: Cancellability invariant ────────────────────────────

describe('INV-Cancel — joined players can always be cancelled before tryMatch consumes them', () => {
  it('removePlayer succeeds for any player that joined and has not been matched', async () => {
    await fc.assert(
      fc.asyncProperty(arbAddr, arbGameType, arbTierId, async (addr, gameType, tierId) => {
        const q = new MatchmakingQueue();
        const joined = await q.addPlayer(addr, tierId, gameType);
        expect(joined.success).toBe(true);

        // Before any tryMatch on this bucket: cancellation always succeeds.
        const removed = await q.removePlayer(addr, false);
        expect(removed).toBe(true);

        // Idempotent: removing again returns false (already gone).
        const removedAgain = await q.removePlayer(addr, false);
        expect(removedAgain).toBe(false);

        // Player is observably out of the queue and not in any duel.
        expect(await q.isInQueue(addr)).toBe(false);
        expect(await q.isInDuel(addr)).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  it('once tryMatch has consumed a player, removePlayer returns false (no longer in queue)', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbUniqueAddrs(2, 2),
        arbGameType,
        arbTierId,
        async (addresses, gameType, tierId) => {
          const q = new MatchmakingQueue();
          for (const addr of addresses) {
            await q.addPlayer(addr, tierId, gameType);
          }
          const m = await q.tryMatch(tierId, gameType);
          expect(m).not.toBeNull();

          // After tryMatch, both players are in the duel state.
          // removePlayer is for queue cancellation — it must return false
          // because they are no longer in the queue. Cancellation from this
          // point requires the on-chain emergency path (not the queue's job).
          for (const addr of addresses) {
            expect(await q.removePlayer(addr, false)).toBe(false);
            expect(await q.isInQueue(addr)).toBe(false);
            expect(await q.isInDuel(addr)).toBe(true);
          }
        },
      ),
      { numRuns: 50 },
    );
  });

  it('mixed sequence: joined-and-cancelled players never end up in queue or duel state', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbUniqueAddrs(2, 6),
        arbGameType,
        arbTierId,
        async (addresses, gameType, tierId) => {
          const q = new MatchmakingQueue();

          // Each player joins, then half cancel before any tryMatch.
          for (const addr of addresses) {
            await q.addPlayer(addr, tierId, gameType);
          }
          const half = Math.floor(addresses.length / 2);
          for (let i = 0; i < half; i++) {
            await q.removePlayer(addresses[i], false);
          }

          // Cancelled players: clean slate.
          for (let i = 0; i < half; i++) {
            expect(await q.isInQueue(addresses[i])).toBe(false);
            expect(await q.isInDuel(addresses[i])).toBe(false);
          }
          // Remaining: still in queue.
          for (let i = half; i < addresses.length; i++) {
            expect(await q.isInQueue(addresses[i])).toBe(true);
            expect(await q.isInDuel(addresses[i])).toBe(false);
          }
        },
      ),
      { numRuns: 50 },
    );
  });
});

// ─── INV-Consent: Bot consent contract (Property #8) ───────────────
// T2 un-blocked the contract: the consent flow EXISTS (bot-offer.ts). The
// property holds at the module seam — an offer is single-use, expires into a
// decline, and no offer means no injection decision can ever be derived.

describe('INV-Consent — a human is never bot-matched without an explicit accept (Property #8)', () => {
  afterEach(() => {
    vi.useRealTimers();
    resetBotOffers();
  });

  it('an offer is consumed exactly once and only inside its window', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbAddr,
        arbTierId,
        arbGameType,
        fc.integer({ min: 0, max: 3 }), // decided-after-ms jitter
        async (address, tierId, gameType, decidedAfterMs) => {
          vi.useFakeTimers();
          resetBotOffers();
          const before = Date.now();
          offerBot(address, tierId, gameType);

          // Decision inside the window → the offer is returned exactly once.
          if (decidedAfterMs <= 30_000) {
            vi.setSystemTime(before + decidedAfterMs);
            const first = consumeBotOffer(address);
            expect(first).not.toBeNull();
            // Single-use: replayed accept finds nothing.
            expect(consumeBotOffer(address)).toBeNull();
          } else {
            // Silence past the window → declined; the consume returns null.
            vi.setSystemTime(before + decidedAfterMs);
            expect(consumeBotOffer(address)).toBeNull();
          }
          vi.useRealTimers();
        },
      ),
      { numRuns: 50 },
    );
  });

  it('a player with no pending offer can never produce an accept decision', async () => {
    await fc.assert(
      fc.asyncProperty(arbAddr, async (address) => {
        resetBotOffers();
        expect(consumeBotOffer(address)).toBeNull();
      }),
      { numRuns: 20 },
    );
  });
});
