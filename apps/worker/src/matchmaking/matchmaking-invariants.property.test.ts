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
 * INV-3 — Unicidad: every player is in ≤1 queue AND ≤1 duel at any time, after
 *         any sequence of join/remove/match/clear ops.
 *           Mutation kill: skip `playerQueues.delete(addr)` after match, or skip
 *           `inDuel.delete(addr)` in clearDuel.
 *
 * INV-5 — Honestidad observable: telemetry counters report reality.
 *         queueDepth(t,g), getTotalWaiting(), getTotalInDuel() are exact, not
 *         inflated. No "presencia falsa" — the system never lies about load.
 *           Mutation kill: replace `playerQueues.size` with `playerQueues.size + 1`
 *           in getTotalWaiting, or count grace-period players in queueDepth.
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
 * These properties are the executable constitution — any future change to
 * matchmaking that breaks one of them must be rejected.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MatchResult } from '../infra/interfaces.js';
import { MatchmakingQueue } from './queue.js';

// ─── Arbitraries ──────────────────────────────────────────────────────

const arbAddr = fc
  .stringMatching(/^[0-9a-f]{40}$/)
  .map((hex) => `0x${hex}` as `0x${string}`);

const arbGameType = fc.constantFrom(0, 1, 2, 3, 4) as fc.Arbitrary<GameType>;
const arbTierId = fc.constantFrom(1, 2, 3);

const arbUniqueAddrs = (min: number, max: number) =>
  fc.uniqueArray(arbAddr, {
    minLength: min,
    maxLength: max,
    selector: (a) => a.toLowerCase(),
  });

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

// ─── INV-3: Unicidad por jugador ──────────────────────────────────────

describe('INV-3 — Unicidad (every player in ≤1 queue AND ≤1 duel)', () => {
  type Op =
    | { type: 'join'; addr: `0x${string}`; tierId: number; gameType: GameType }
    | { type: 'remove'; addr: `0x${string}` }
    | { type: 'match'; tierId: number; gameType: GameType }
    | { type: 'clear'; addr: `0x${string}` };

  const arbOp: fc.Arbitrary<Op> = fc.oneof(
    fc.record({
      type: fc.constant('join' as const),
      addr: arbAddr,
      tierId: arbTierId,
      gameType: arbGameType,
    }),
    fc.record({
      type: fc.constant('remove' as const),
      addr: arbAddr,
    }),
    fc.record({
      type: fc.constant('match' as const),
      tierId: arbTierId,
      gameType: arbGameType,
    }),
    fc.record({
      type: fc.constant('clear' as const),
      addr: arbAddr,
    }),
  );

  it('after any random sequence of ops, no player is in queue AND duel simultaneously', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(arbOp, { minLength: 1, maxLength: 30 }),
        async (ops) => {
          const q = new MatchmakingQueue();
          const known = new Set<string>();

          for (const op of ops) {
            if ('addr' in op) known.add(op.addr.toLowerCase());

            switch (op.type) {
              case 'join':
                await q.addPlayer(op.addr, op.tierId, op.gameType);
                break;
              case 'remove':
                await q.removePlayer(op.addr, false);
                break;
              case 'match':
                await q.tryMatch(op.tierId, op.gameType);
                break;
              case 'clear':
                await q.clearDuel(op.addr);
                break;
            }

            // Invariant after EACH op: no player in both states.
            for (const lower of known) {
              const a = lower as `0x${string}`;
              const inQueue = await q.isInQueue(a);
              const inDuel = await q.isInDuel(a);
              expect(inQueue && inDuel).toBe(false);
            }
          }
        },
      ),
      { numRuns: 50 },
    );
  });

  it('a player added twice is rejected the second time (single-queue invariant)', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbAddr,
        arbTierId,
        arbTierId,
        arbGameType,
        arbGameType,
        async (addr, tier1, tier2, game1, game2) => {
          const q = new MatchmakingQueue();
          const r1 = await q.addPlayer(addr, tier1, game1);
          expect(r1.success).toBe(true);

          const r2 = await q.addPlayer(addr, tier2, game2);
          expect(r2.success).toBe(false);
          if (!r2.success) {
            expect(r2.errorCode).toBe('ALREADY_IN_QUEUE');
          }
        },
      ),
      { numRuns: 50 },
    );
  });

  // Pair release symmetry — discovered as a Stryker survivor (L275 in queue.ts):
  // mutating `inDuel.set(p2, {...})` to `inDuel.set(p2, {})` corrupted the
  // partner reference, but only clearDuel(p2) exposed it (clearDuel(p1) still
  // worked because L270 was untouched). This test enforces SYMMETRIC pair
  // release — clearDuel from either side must release both.
  it('clearDuel from either matched side releases both partners (pair invariant)', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbAddr,
        arbAddr,
        arbGameType,
        arbTierId,
        fc.boolean(),
        async (a, b, gameType, tierId, clearViaSecond) => {
          if (a.toLowerCase() === b.toLowerCase()) return;
          const q = new MatchmakingQueue();
          await q.addPlayer(a, tierId, gameType);
          await q.addPlayer(b, tierId, gameType);
          const m = await q.tryMatch(tierId, gameType);
          expect(m).not.toBeNull();
          // biome-ignore lint/style/noNonNullAssertion: verified above
          expect(await q.isInDuel(m!.player1)).toBe(true);
          // biome-ignore lint/style/noNonNullAssertion: verified above
          expect(await q.isInDuel(m!.player2)).toBe(true);

          // Clear from one side — picked randomly per run
          // biome-ignore lint/style/noNonNullAssertion: verified above
          const clearTarget = clearViaSecond ? m!.player2 : m!.player1;
          await q.clearDuel(clearTarget);

          // Both sides must be released — partner reference enables this
          // biome-ignore lint/style/noNonNullAssertion: verified above
          expect(await q.isInDuel(m!.player1)).toBe(false);
          // biome-ignore lint/style/noNonNullAssertion: verified above
          expect(await q.isInDuel(m!.player2)).toBe(false);

          // Both can rejoin the queue afterwards (no orphaned in-duel state)
          const rA = await q.addPlayer(a, tierId, gameType);
          const rB = await q.addPlayer(b, tierId, gameType);
          expect(rA.success).toBe(true);
          expect(rB.success).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ─── INV-5: Honestidad observable ─────────────────────────────────────

describe('INV-5 — Honestidad observable (counters reflect reality, no inflation)', () => {
  it('queueDepth(t,g) equals exact (joins - matches removed) for that bucket', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbUniqueAddrs(2, 12),
        arbGameType,
        arbTierId,
        async (addresses, gameType, tierId) => {
          const q = new MatchmakingQueue();
          let successfulJoins = 0;
          for (const addr of addresses) {
            const r = await q.addPlayer(addr, tierId, gameType);
            if (r.success) successfulJoins++;
          }
          // Before any match: depth must equal joins
          expect(await q.queueDepth(tierId, gameType)).toBe(successfulJoins);

          let matchesDone = 0;
          while ((await q.tryMatch(tierId, gameType)) !== null) {
            matchesDone++;
            // After each match: depth decreases by exactly 2
            expect(await q.queueDepth(tierId, gameType)).toBe(
              successfulJoins - 2 * matchesDone,
            );
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('getTotalWaiting() equals sum of queueDepth across all (tier, gameType)', async () => {
    type Op = { addr: `0x${string}`; tierId: number; gameType: GameType };

    const arbOp: fc.Arbitrary<Op> = fc.record({
      addr: arbAddr,
      tierId: arbTierId,
      gameType: arbGameType,
    });

    await fc.assert(
      fc.asyncProperty(fc.array(arbOp, { minLength: 1, maxLength: 20 }), async (ops) => {
        const q = new MatchmakingQueue();
        for (const op of ops) {
          await q.addPlayer(op.addr, op.tierId, op.gameType);
        }

        // Sum all observable buckets
        let observedSum = 0;
        for (const tier of [1, 2, 3]) {
          for (const game of [0, 1, 2, 3, 4]) {
            observedSum += await q.queueDepth(tier, game as GameType);
          }
        }

        // The aggregate counter must equal the sum of per-bucket counters.
        // No bucket can be "hidden" or "ghosted" from the aggregate.
        expect(await q.getTotalWaiting()).toBe(observedSum);
      }),
      { numRuns: 100 },
    );
  });

  it('getTotalInDuel() equals exactly 2 × matches not yet cleared', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbUniqueAddrs(4, 12),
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

          let matched = 0;
          let m: MatchResult | null;
          // biome-ignore lint/suspicious/noAssignInExpressions: drain pattern
          while ((m = await q.tryMatch(tierId, gameType)) !== null) {
            matched++;
            // Honesty: after every match, in-duel count is 2 × matches
            expect(await q.getTotalInDuel()).toBe(2 * matched);
          }

          // Clear half the matched pairs — counter must update honestly
          const matches = matched;
          for (let i = 0; i < Math.floor(matches / 2); i++) {
            await q.clearDuel(even[2 * i]);
            // clearDuel of one player also clears its partner (pair invariant)
          }
          expect(await q.getTotalInDuel()).toBe(
            2 * (matches - Math.floor(matches / 2)),
          );
        },
      ),
      { numRuns: 50 },
    );
  });
});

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
            expect(await q.isInQueue(b)).toBe(
              inQueueBBefore.get(b.toLowerCase()),
            );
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
      fc.asyncProperty(
        arbAddr,
        arbGameType,
        arbTierId,
        async (addr, gameType, tierId) => {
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
        },
      ),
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

// ─── INV-Consent: Bot consent contract (Property #8) ─────────────────

describe('INV-Consent — humano nunca emparejado con bot sin consentimiento explícito', () => {
  /**
   * Property #8 of MATCHMAKING-CONSTITUTION made executable. The contract:
   *
   *   1. Player joins queue.
   *   2. After timeout, server sends `queue:bot_offered` to the player.
   *   3. Player CHOOSES — replies with `queue:bot_accepted` or `queue:leave`.
   *   4. Only on accept: server creates a bot opponent and proceeds to match.
   *
   * These exercise the consent module's public contract directly. The wiring
   * between `bot.ts` timer → `offerBotMatch` is covered by `bot.test.ts`;
   * here we assert the constitutional property — no `match:found` ever
   * reaches the player without an explicit `queue:bot_accepted` from them.
   */

  const PLAYER = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;
  const TIER = 1;
  const GAME: GameType = 0;
  const OFFER_TIMEOUT_MS = 10_000;

  function makeConsentDeps() {
    return {
      notifyPlayer: vi.fn().mockReturnValue(true),
      onAccept: vi.fn().mockResolvedValue(undefined),
      removePlayer: vi.fn().mockResolvedValue(true),
      timeoutMs: OFFER_TIMEOUT_MS,
    };
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(async () => {
    const { cancelAllOffers } = await import('./bot-consent.js');
    cancelAllOffers();
    vi.useRealTimers();
  });

  it('queue:bot_offered is sent to player on timeout, NOT match:found directly', async () => {
    const { offerBotMatch } = await import('./bot-consent.js');
    const deps = makeConsentDeps();

    await offerBotMatch(PLAYER, TIER, GAME, deps);

    const types = deps.notifyPlayer.mock.calls.map((c) => (c[1] as { type: string }).type);
    expect(types).toContain('queue:bot_offered');
    expect(types).not.toContain('match:found');
    expect(deps.onAccept).not.toHaveBeenCalled();
  });

  it('match:found is sent only after queue:bot_accepted is received from the client', async () => {
    const { offerBotMatch, acceptBotMatch } = await import('./bot-consent.js');
    const deps = makeConsentDeps();

    await offerBotMatch(PLAYER, TIER, GAME, deps);
    // Before the client sends queue:bot_accepted, no match has been triggered.
    expect(deps.onAccept).not.toHaveBeenCalled();

    // Client now accepts.
    await acceptBotMatch(PLAYER, deps);

    // The accept callback (which executes the bot pairing) fires exactly once
    // with the player address and the bucket they were offered.
    expect(deps.onAccept).toHaveBeenCalledExactlyOnceWith(PLAYER, TIER, GAME);
  });

  it('queue:leave received instead of queue:bot_accepted: player exits cleanly, no match', async () => {
    const { offerBotMatch, declineBotMatch, hasPendingOffer } = await import('./bot-consent.js');
    const deps = makeConsentDeps();

    await offerBotMatch(PLAYER, TIER, GAME, deps);
    declineBotMatch(PLAYER);

    expect(hasPendingOffer(PLAYER)).toBe(false);
    expect(deps.onAccept).not.toHaveBeenCalled();
    // No extra messages emitted by the consent module on decline — the
    // leave-queue handler owns the queue:left reply.
    const typesAfterOffer = deps.notifyPlayer.mock.calls
      .slice(1)
      .map((c) => (c[1] as { type: string }).type);
    expect(typesAfterOffer).toHaveLength(0);
  });

  it('silence after queue:bot_offered (no accept, no leave) → grace timeout → exit cleanly', async () => {
    const { offerBotMatch, hasPendingOffer } = await import('./bot-consent.js');
    const deps = makeConsentDeps();

    await offerBotMatch(PLAYER, TIER, GAME, deps);
    await vi.advanceTimersByTimeAsync(OFFER_TIMEOUT_MS);

    expect(hasPendingOffer(PLAYER)).toBe(false);
    expect(deps.onAccept).not.toHaveBeenCalled();
    // On silence the consent module emits queue:left so the client clears
    // its matchmaking UI — same wire shape as explicit decline.
    const lastCallType = (
      deps.notifyPlayer.mock.calls[deps.notifyPlayer.mock.calls.length - 1]?.[1] as
        | { type: string }
        | undefined
    )?.type;
    expect(lastCallType).toBe('queue:left');
  });
});
