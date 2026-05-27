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

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatchmakingQueue } from './queue.js';
import {
  arbAddr,
  arbGameType,
  arbTierId,
  arbUniqueAddrs,
} from './matchmaking-invariants-test-helpers.js';
import {
  acceptBotMatch,
  cancelAllOffers,
  declineBotMatch,
  hasPendingOffer,
  offerBotMatch,
} from './bot-consent.js';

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
   *
   * @flake-fix bot-consent symbols use the top-level static import — previously
   * each test did `await import('./bot-consent.js')`, which under full-suite
   * CPU pressure (other forks running fast-check with numRuns=100) could exceed
   * the 5s default testTimeout on first transform/resolve. `vi.useFakeTimers()`
   * already replaces `globalThis.setTimeout` without needing module reload.
   * testTimeout raised to 10s as defense-in-depth, mirroring OFFER_TIMEOUT_MS.
   */

  const PLAYER = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;
  const TIER = 1;
  const GAME: GameType = 0;
  const OFFER_TIMEOUT_MS = 10_000;
  const TEST_TIMEOUT_MS = 10_000;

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

  afterEach(() => {
    cancelAllOffers();
    vi.useRealTimers();
  });

  it(
    'queue:bot_offered is sent to player on timeout, NOT match:found directly',
    async () => {
      const deps = makeConsentDeps();

      await offerBotMatch(PLAYER, TIER, GAME, deps);

      const types = deps.notifyPlayer.mock.calls.map((c) => (c[1] as { type: string }).type);
      expect(types).toContain('queue:bot_offered');
      expect(types).not.toContain('match:found');
      expect(deps.onAccept).not.toHaveBeenCalled();
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'match:found is sent only after queue:bot_accepted is received from the client',
    async () => {
      const deps = makeConsentDeps();

      await offerBotMatch(PLAYER, TIER, GAME, deps);
      // Before the client sends queue:bot_accepted, no match has been triggered.
      expect(deps.onAccept).not.toHaveBeenCalled();

      // Client now accepts.
      await acceptBotMatch(PLAYER, deps);

      // The accept callback (which executes the bot pairing) fires exactly once
      // with the player address and the bucket they were offered.
      expect(deps.onAccept).toHaveBeenCalledExactlyOnceWith(PLAYER, TIER, GAME);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'queue:leave received instead of queue:bot_accepted: player exits cleanly, no match',
    async () => {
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
    },
    TEST_TIMEOUT_MS,
  );

  it(
    'silence after queue:bot_offered (no accept, no leave) → grace timeout → exit cleanly',
    async () => {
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
    },
    TEST_TIMEOUT_MS,
  );
});
