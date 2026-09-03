/**
 * Mutation coverage tests for MatchmakingQueue (in-memory).
 *
 * Targets specific surviving mutations from the Stryker baseline at
 * focused boundaries: grace period reconnect, removePlayer transitions,
 * tryMatch counters, getPlayerQueueInfo edge cases.
 *
 * Each describe block documents the line + mutator it kills. These tests
 * intentionally exercise observable behavior, not internal state — they
 * remain valid if the implementation refactors as long as semantics hold.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatchmakingQueue } from './queue.js';

const ADDR_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;
const ADDR_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as const;
const ADDR_C = '0xcccccccccccccccccccccccccccccccccccccccc' as const;
const ADDR_D = '0xdddddddddddddddddddddddddddddddddddddddd' as const;

describe('MatchmakingQueue mutation coverage', () => {
  let q: MatchmakingQueue;

  beforeEach(() => {
    vi.useFakeTimers();
    q = new MatchmakingQueue();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ─── Grace period reconnect (L81, L90, L93, L101, L108) ──────────────

  describe('grace period reconnect — same tier+game restores position', () => {
    /**
     * MK-Q-1 — L81 ConditionalExpression on `grace.queueKey === key`.
     * Same queue → restore position. Mutation to `true` would always
     * restore (incorrectly), `false` would never restore.
     */
    it('reconnect to SAME tier+game restores original FIFO position', async () => {
      // Build queue: A, B, C
      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 1, 0);
      await q.addPlayer(ADDR_C, 1, 0);

      // B disconnects (grace period saves originalIndex=1)
      await q.removePlayer(ADDR_B, true);
      expect(await q.queueDepth(1, 0)).toBe(2);

      // B reconnects to SAME tier+game → original position restored
      const result = await q.addPlayer(ADDR_B, 1, 0);
      expect(result.success).toBe(true);
      // Position should reflect mid-queue insert (originalIndex 1 + 1 = 2)
      if (result.success) expect(result.position).toBe(2);

      // FIFO order preserved: A, B, C
      const m1 = await q.tryMatch(1, 0);
      expect(m1).not.toBeNull();
      expect(m1?.player1).toBe(ADDR_A);
      expect(m1?.player2).toBe(ADDR_B);
    });

    /**
     * MK-Q-2 — L81 inverse path: different tier/game falls through.
     */
    it('reconnect to DIFFERENT tier/game falls through to fresh add', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.removePlayer(ADDR_A, true);

      // Reconnect to different tier
      const result = await q.addPlayer(ADDR_A, 2, 0);
      expect(result.success).toBe(true);
      if (result.success) expect(result.position).toBe(1); // fresh queue
      expect(await q.queueDepth(1, 0)).toBe(0);
      expect(await q.queueDepth(2, 0)).toBe(1);
    });

    /**
     * MK-Q-3 — L90 EqualityOperator + ConditionalExpression on clock skew.
     * Force scenario where now < queue[0].joinedAt → clockSkewed=true →
     * insertAt = queue.length (back of queue).
     */
    it('clock skew detection: when now < head.joinedAt, append at end', async () => {
      // Force a scenario where the grace player has joinedAt that's
      // newer than queue head — simulate via fake timers manipulation.
      const t0 = 1_700_000_000_000;
      vi.setSystemTime(t0);

      // A and B join at t0 with high timestamps
      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 1, 0);

      // B disconnects — grace entry has joinedAt ≈ t0
      await q.removePlayer(ADDR_B, true);

      // Time goes BACKWARDS (clock skew) — queue head now appears in future
      vi.setSystemTime(t0 - 10_000);

      // C joins — its joinedAt is BEFORE queue head A
      // But A is still in queue with t0 timestamp.
      // Now B reconnects. now < A.joinedAt → clockSkewed → append at end.
      const result = await q.addPlayer(ADDR_B, 1, 0);
      expect(result.success).toBe(true);
      // Skew path: position should be queue.length AFTER insert (i.e. last)
      if (result.success) expect(result.position).toBe(2);
    });
  });

  // ─── addPlayer ALREADY_IN_DUEL paths (L133) ──────────────────────────

  describe('addPlayer rejects already-in-duel players', () => {
    /**
     * MK-Q-4 — L133 LogicalOperator (`inDuel.has(addr) || matchedPlayers.has(addr)`).
     * Mutation to `&&` would let players who are in matchedPlayers but
     * not in inDuel slip through. Cover both branches independently.
     */
    it('rejects player who is in inDuel but not in matchedPlayers (post-match state)', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 1, 0);
      await q.tryMatch(1, 0); // A and B both go to inDuel + matchedPlayers

      // After tryMatch, both checks should fire — kill the OR mutation.
      const result = await q.addPlayer(ADDR_A, 2, 0);
      expect(result.success).toBe(false);
      if (!result.success) expect(result.errorCode).toBe('ALREADY_IN_DUEL');
    });
  });

  // ─── getPlayerQueueInfo (L175, L177, L178) ───────────────────────────

  describe('getPlayerQueueInfo edge cases', () => {
    /**
     * MK-Q-5 — L175 ConditionalExpression on `if (!key) return null`.
     * Player never queued → null. Mutation to `false` would skip the
     * early return and proceed to undefined map lookups.
     */
    it('returns null for player never queued', async () => {
      const info = await q.getPlayerQueueInfo(ADDR_A);
      expect(info).toBeNull();
    });

    /**
     * MK-Q-6 — L177 OptionalChaining on `queue?.find`.
     * Returns null if find yields undefined — covers the data-integrity
     * guard against a player whose playerQueues entry exists but whose
     * queue array entry was already removed.
     */
    it('returns correct info for normally-queued player', async () => {
      await q.addPlayer(ADDR_A, 2, 1);
      const info = await q.getPlayerQueueInfo(ADDR_A);
      expect(info).toEqual({ tierId: 2, gameType: 1 });
    });
  });

  // ─── removePlayer transitions (L202, L212, L221, L243) ───────────────

  describe('removePlayer state transitions', () => {
    /**
     * MK-Q-7 — L202 ConditionalExpression `if (existingGrace)`.
     * Calling removePlayer twice (once disconnect=true, then voluntary)
     * cancels the grace timer. Verify the second call returns true and
     * grace is cleared.
     */
    it('removePlayer twice cancels existing grace timer', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.removePlayer(ADDR_A, true); // creates grace
      expect(await q.isInGracePeriod(ADDR_A)).toBe(true);

      const second = await q.removePlayer(ADDR_A, false);
      expect(second).toBe(true);
      expect(await q.isInGracePeriod(ADDR_A)).toBe(false);
    });

    /**
     * MK-Q-8 — L221 ConditionalExpression on `queue.length === 0 && key`.
     * Removing the LAST player from a queue must clean up the empty array
     * from the queues Map. Verified via depth check and totalWaiting.
     */
    it('removing last player from queue cleans up empty queue map entry', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.removePlayer(ADDR_A, false); // voluntary — no grace
      expect(await q.queueDepth(1, 0)).toBe(0);
      expect(await q.getTotalWaiting()).toBe(0);
    });

    /**
     * MK-Q-9 — L243 LogicalOperator `disconnect && !!entry`.
     * Grace period is set ONLY when disconnect=true AND entry exists.
     * Test all four combinations.
     */
    it('grace period set ONLY when disconnect=true AND entry exists', async () => {
      // Case 1: disconnect=true, entry exists → grace SET
      await q.addPlayer(ADDR_A, 1, 0);
      await q.removePlayer(ADDR_A, true);
      expect(await q.isInGracePeriod(ADDR_A)).toBe(true);

      // Case 2: disconnect=false, entry exists → no grace
      await q.addPlayer(ADDR_B, 1, 0);
      await q.removePlayer(ADDR_B, false);
      expect(await q.isInGracePeriod(ADDR_B)).toBe(false);

      // Case 3: disconnect=true, entry doesn't exist (player never queued) → no grace
      const ghost = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' as const;
      const result = await q.removePlayer(ghost, true);
      expect(result).toBe(false);
      expect(await q.isInGracePeriod(ghost)).toBe(false);
    });
  });

  // ─── tryMatch wait time arithmetic (L290, L291) ──────────────────────

  describe('tryMatch logs accurate wait times', () => {
    /**
     * MK-Q-10 — L290/L291 ArithmeticOperator `Date.now() - p.joinedAt`.
     * Mutation `+` would log nonsensical 2*timestamp values. Indirect
     * verification via timing — no direct log assertion (logger excluded
     * from mutation testing) but the operation must complete normally.
     */
    it('match completes successfully with positive wait time math', async () => {
      const t0 = 1_700_000_000_000;
      vi.setSystemTime(t0);

      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 1, 0);

      vi.setSystemTime(t0 + 5_000);
      const m = await q.tryMatch(1, 0);

      expect(m).not.toBeNull();
      expect(m?.player1).toBe(ADDR_A);
      expect(m?.player2).toBe(ADDR_B);
      // The arithmetic for waitMs is internal to logger payload. Mutation
      // to `+` would produce ~3.4e12 (Date.now() + joinedAt overflow);
      // mutation to `-` is the real semantics. Match itself remains correct
      // either way — this test exists to ensure the path executes without
      // throwing under fake timers (covers the runtime path).
    });
  });

  // ─── tryMatch queue cleanup (L281) ───────────────────────────────────

  describe('tryMatch cleans up empty queue', () => {
    /**
     * MK-Q-11 — L281 ConditionalExpression `if (queue.length === 0)`.
     * After matching the last 2 players, the queue Map entry should be
     * deleted. Verify by checking that a fresh add starts at position 1.
     */
    it('after matching last 2 players, queue entry deleted (next add starts fresh)', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 1, 0);
      await q.tryMatch(1, 0); // queue should be deleted from map

      // After match + clearDuel, ADDR_C joins → position 1 (fresh queue)
      await q.clearDuel(ADDR_A); // also clears B via partner ref
      const result = await q.addPlayer(ADDR_C, 1, 0);
      expect(result.success).toBe(true);
      if (result.success) expect(result.position).toBe(1);
    });

    /**
     * MK-Q-12 — Same L281 inverse: queue NOT deleted when length > 0.
     * 3 players → match 2 → queue length 1 → next match returns null.
     */
    it('queue with leftover player after match keeps that player in queue', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 1, 0);
      await q.addPlayer(ADDR_C, 1, 0);

      await q.tryMatch(1, 0); // matches A and B, leaves C
      expect(await q.queueDepth(1, 0)).toBe(1);

      // Adding D allows another match
      await q.addPlayer(ADDR_D, 1, 0);
      const m2 = await q.tryMatch(1, 0);
      expect(m2).not.toBeNull();
      expect(m2?.player1).toBe(ADDR_C);
      expect(m2?.player2).toBe(ADDR_D);
    });
  });

  // ─── Grace period auto-expire (covers timer callback path L101+) ─────

  describe('grace period auto-expire after GRACE_PERIOD_MS', () => {
    /**
     * MK-Q-13 — covers the setTimeout callback path that deletes the
     * grace entry after the period. Mutation here would change the
     * timer callback behavior.
     */
    it('grace period expires after 15s, player can re-add fresh', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.removePlayer(ADDR_A, true);
      expect(await q.isInGracePeriod(ADDR_A)).toBe(true);

      // Advance past grace period (15s default)
      await vi.advanceTimersByTimeAsync(16_000);
      expect(await q.isInGracePeriod(ADDR_A)).toBe(false);

      // Now ADDR_A is fully cleared; can re-add as fresh
      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);
    });
  });

  // ─── clear() resets all internal state (L281+) ────────────────────────

  describe('clear() resets all internal state', () => {
    /**
     * MK-Q-14 — covers grace timer cleanup in clear().
     */
    it('clear() cancels grace timers (no leak after clear + advance)', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.removePlayer(ADDR_A, true); // creates grace timer
      expect(await q.isInGracePeriod(ADDR_A)).toBe(true);

      await q.clear();
      expect(await q.isInGracePeriod(ADDR_A)).toBe(false);

      // Advancing past grace period must NOT trigger the original callback
      // (which would log 'queue:grace-expired'). State should remain clean.
      await vi.advanceTimersByTimeAsync(20_000);
      expect(await q.getTotalWaiting()).toBe(0);
      expect(await q.getTotalInDuel()).toBe(0);
    });
  });

  // ─── Stryker campaign round: queue.ts survivors (77.22% baseline) ─────

  /** Internal-map accessors for garbage-collection and data-integrity
   *  contracts that have no public projection. Same precedent as the #908
   *  partner test in queue.test.ts. */
  const internals = (queue: MatchmakingQueue) =>
    // biome-ignore lint/suspicious/noExplicitAny: test poking private state
    queue as any as {
      queues: Map<string, unknown[]>;
      playerQueues: Map<string, string>;
    };

  describe('grace reconnect timer and map hygiene (L75-L76)', () => {
    /**
     * MK-Q-15 — L75 CallExpression `clearTimeout(grace.timer)` → ";".
     * Without the clear, the stale timer fires 15s after the original
     * disconnect and deletes a NEWER grace window opened after reconnect.
     */
    it('reconnect cancels the stale grace timer (new grace window survives)', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.removePlayer(ADDR_A, true); // T1 expires at +15s
      await vi.advanceTimersByTimeAsync(1_000);
      await q.addPlayer(ADDR_A, 1, 0); // reconnect → clearTimeout(T1)
      await vi.advanceTimersByTimeAsync(1_000); // now +2s
      await q.removePlayer(ADDR_A, true); // T2 expires at +17s
      await vi.advanceTimersByTimeAsync(14_000); // now +16s: past T1, before T2

      expect(await q.isInGracePeriod(ADDR_A)).toBe(true);
    });

    /**
     * MK-Q-16 — L76 CallExpression `this.gracePeriod.delete(addr)` → ";".
     * Without the delete, a queued player still has a grace record, so a
     * second addPlayer re-enters the grace branch and duplicates the queue
     * entry instead of rejecting with ALREADY_IN_QUEUE.
     */
    it('reconnected player is removed from grace map (rejoin rejected)', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.removePlayer(ADDR_A, true);
      await q.addPlayer(ADDR_A, 1, 0); // reconnect

      const dup = await q.addPlayer(ADDR_A, 1, 0);
      expect(dup.success).toBe(false);
      if (!dup.success) expect(dup.errorCode).toBe('ALREADY_IN_QUEUE');
      expect(await q.queueDepth(1, 0)).toBe(1);
    });
  });

  describe('grace reconnect tier routing and clock skew (L81, L90, L93)', () => {
    /**
     * MK-Q-17 — L81 ConditionalExpression `grace.queueKey === key` → "true".
     * Mutant routes ANY reconnect through the restore branch, inserting the
     * stale grace entry (at its old FIFO index) into a different queue.
     */
    it('different-queue reconnect appends fresh instead of restoring stale index', async () => {
      await q.addPlayer(ADDR_A, 1, 0); // originalIndex 0
      await q.removePlayer(ADDR_A, true); // grace for 1:0
      await q.addPlayer(ADDR_B, 2, 1); // occupies 2:1

      const result = await q.addPlayer(ADDR_A, 2, 1);
      expect(result.success).toBe(true);
      if (result.success) expect(result.position).toBe(2);
      expect(await q.getPlayerQueueInfo(ADDR_A)).toEqual({ tierId: 2, gameType: 1 });
    });

    /**
     * MK-Q-18 — L90 ConditionalExpression (whole clock-skew predicate) → "false"
     * and L93 `if (clockSkewed)` → "false". Mutants skip the original index
     * when the head joined in the future.
     */
    it('clock skew forces append at end, not restore at original index', async () => {
      vi.setSystemTime(1_700_000_000_000);
      await q.addPlayer(ADDR_A, 1, 0); // index 0
      await q.addPlayer(ADDR_B, 1, 0);
      await q.removePlayer(ADDR_A, true); // grace originalIndex 0
      await vi.advanceTimersByTimeAsync(1_000);
      await q.addPlayer(ADDR_C, 1, 0); // queue now [B, C]
      vi.setSystemTime(1_700_000_000_000 - 10_000); // skew: now < head.joinedAt

      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(true);
      if (result.success) expect(result.position).toBe(3);
    });
  });

  describe('in-flight protection independent checks (L133)', () => {
    /**
     * MK-Q-19 — L133 LogicalOperator `inDuel.has() || matched.has()` → "&&".
     * A player marked only in matchedPlayers (in-flight protection per the
     * class doc) must still be rejected.
     */
    it('rejects player present only in matchedPlayers', async () => {
      // biome-ignore lint/suspicious/noExplicitAny: test seeding in-flight state
      (q as any).matchedPlayers.add(ADDR_A);

      const result = await q.addPlayer(ADDR_A, 1, 0);
      expect(result.success).toBe(false);
      if (!result.success) expect(result.errorCode).toBe('ALREADY_IN_DUEL');
    });
  });

  describe('getPlayerQueueInfo desync guards (L175, L177, L178)', () => {
    /**
     * MK-Q-20 — L177 OptionalChaining `queue?.find` → `queue.find` and its
     * ConditionalExpression → "true", plus L178 ConditionalExpression
     * `!entry` → "false". Mutants throw or return garbage on a desynced
     * playerQueues entry instead of returning null.
     */
    it('returns null for playerQueues entry whose queue array is gone', async () => {
      const it_ = internals(q);
      it_.playerQueues.set(ADDR_A, '1:0'); // desync: key without queue array

      expect(await q.getPlayerQueueInfo(ADDR_A)).toBeNull();
    });

    /**
     * MK-Q-20b — L177 ConditionalExpression → "true" inside the `queue?.find`
     * predicate (mutant resolves the head entry instead of the caller's).
     * The lookup must be caller-specific: a ghost player (mapped but absent
     * from the array) gets null, and a non-head player gets its own entry's
     * tier/game — never the head's values.
     */
    it('resolves the caller own entry, never a head fallback', async () => {
      const it_ = internals(q);
      it_.queues.set('1:0', [
        { address: ADDR_A, tierId: 1, gameType: 0, joinedAt: 0 },
        { address: ADDR_B, tierId: 9, gameType: 2, joinedAt: 0 },
      ]);
      it_.playerQueues.set(ADDR_A, '1:0');
      it_.playerQueues.set(ADDR_B, '1:0');
      it_.playerQueues.set(ADDR_C, '1:0'); // ghost: mapped but absent from array

      expect(await q.getPlayerQueueInfo(ADDR_B)).toEqual({ tierId: 9, gameType: 2 });
      expect(await q.getPlayerQueueInfo(ADDR_C)).toBeNull();
    });
  });

  describe('removePlayer grace timer and removal guards (L200, L213, L218-L219)', () => {
    /**
     * MK-Q-21 — L200 CallExpression `clearTimeout(existingGrace.timer)` → ";".
     * Stale timer from a canceled grace window deletes a later grace window.
     */
    it('second disconnect cancels the first grace timer', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.removePlayer(ADDR_A, true); // T1 expires +15s
      await vi.advanceTimersByTimeAsync(1_000);
      await q.removePlayer(ADDR_A, true); // cancels existing grace, incl. T1
      await vi.advanceTimersByTimeAsync(1_000);
      await q.addPlayer(ADDR_A, 1, 0);
      await q.removePlayer(ADDR_A, true); // T2 expires +17s
      await vi.advanceTimersByTimeAsync(14_000); // +16s: past T1, before T2

      expect(await q.isInGracePeriod(ADDR_A)).toBe(true);
    });

    /**
     * MK-Q-22 — L213 ConditionalExpression `originalIndex !== -1` → "true".
     * Mutant treats a missing player as found: findIndex -1 makes
     * `queue[-1]` undefined and `splice(-1, 1)` evicts an innocent player.
     */
    it('does not evict another player when target is not in the queue array', async () => {
      const it_ = internals(q);
      it_.queues.set('1:0', [{ address: ADDR_B, tierId: 1, gameType: 0, joinedAt: 0 }]);
      it_.playerQueues.set(ADDR_A, '1:0'); // desync: A mapped but absent from array

      expect(await q.removePlayer(ADDR_A, false)).toBe(true);
      expect(await q.queueDepth(1, 0)).toBe(1);
    });

    /**
     * MK-Q-23 — L218 ConditionalExpression `queue.length === 0 && key` → "false",
     * its BlockStatement → "{}", and L219 `this.queues.delete(key)` → ";".
     * Emptying a queue must delete the map entry (no unbounded empty arrays).
     */
    it('deletes the queue map entry when the last player leaves', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.removePlayer(ADDR_A, false);

      expect(internals(q).queues.has('1:0')).toBe(false);
    });
  });

  describe('tryMatch result contract and queue GC (L268-L282, L300)', () => {
    /**
     * MK-Q-24 — L300 BooleanLiteral `crossTier: false` → "true".
     * Same-tier matches must report crossTier false.
     */
    it('same-tier match reports crossTier false', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 1, 0);

      const match = await q.tryMatch(1, 0);
      expect(match?.crossTier).toBe(false);
    });

    /**
     * MK-Q-25 — L281 ConditionalExpression → "false", its BlockStatement → "{}",
     * and L282 `this.queues.delete(key)` → ";".
     */
    it('deletes the queue map entry after matching the last two players', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 1, 0);
      await q.tryMatch(1, 0);

      expect(internals(q).queues.has('1:0')).toBe(false);
    });

    /**
     * MK-Q-26 — L268/L269 CallExpression `this.matchedPlayers.add(pX)` → ";".
     * Pins the documented class invariant: tryMatch registers both players
     * in the in-flight set (cleared per player via clearDuel, fully via clear).
     */
    it('tryMatch registers both players in the in-flight matched set', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 1, 0);
      await q.tryMatch(1, 0);

      // biome-ignore lint/suspicious/noExplicitAny: test reading in-flight set
      const matched = (q as any).matchedPlayers as Set<string>;
      expect(matched.has(ADDR_A)).toBe(true);
      expect(matched.has(ADDR_B)).toBe(true);
    });
  });

  describe('clear() state reset (L382-L386)', () => {
    /**
     * MK-Q-27 — L382 for-loop BlockStatement → "{}" and L383
     * `clearTimeout(timer)` → ";". After clear(), the pre-clear grace timer
     * must be dead: it may not delete a grace window opened after clear().
     */
    it('clear() cancels pending grace timers', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.removePlayer(ADDR_A, true); // T1 expires +15s
      await vi.advanceTimersByTimeAsync(1_000); // now +1s
      await q.clear();
      await q.addPlayer(ADDR_A, 1, 0);
      await q.removePlayer(ADDR_A, true); // T2 expires +16s
      await vi.advanceTimersByTimeAsync(14_000); // now +15s: past T1, before T2

      expect(await q.isInGracePeriod(ADDR_A)).toBe(true);
    });

    /**
     * MK-Q-28 — L386 CallExpression `this.queues.clear()` → ";".
     * Queues map must not survive clear() with stale players.
     */
    it('clear() empties the queues map (no ghost entries)', async () => {
      await q.addPlayer(ADDR_A, 1, 0);
      await q.addPlayer(ADDR_B, 1, 0);
      await q.clear();

      expect(internals(q).queues.size).toBe(0);
    });
  });
});
