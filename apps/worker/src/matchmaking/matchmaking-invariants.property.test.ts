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
 * These properties are the executable constitution — any future change to
 * matchmaking that breaks one of them must be rejected.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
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
});
