/**
 * Property-based invariant tests — INV-3 and INV-5.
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
 * Part of the matchmaking invariant suite. See sibling files:
 *   matchmaking-invariants.property.test.ts          — INV-1, INV-2
 *   matchmaking-invariants-determinism.property.test.ts — INV-Q10, INV-MP
 *   matchmaking-invariants-isolation.property.test.ts   — INV-BI, INV-Cancel, INV-Consent
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { MatchResult } from '../infra/interfaces.js';
import { MatchmakingQueue } from './queue.js';
import {
  arbAddr,
  arbGameType,
  arbTierId,
  arbUniqueAddrs,
} from './matchmaking-invariants-test-helpers.js';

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
