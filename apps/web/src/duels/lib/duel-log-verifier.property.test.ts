/**
 * Property-based invariants for DuelLogVerifier — §4 of `docs/DUEL-GAMES-CONSTITUTION.md`.
 * fast-check 4.7. 5 INV-X / 5 it() blocks.
 *
 * `extractAndVerifyDuelLog` decides whether a `DuelResolved` log agrees with
 * the optimistic WS hint. Property tests pin down its filter + cross-validate
 * contract under arbitrary Wagmi log shapes (incl. partial decodes).
 *
 * @security CRITICAL — this is the JS-side fund-safety boundary between WS
 *   optimistic UX and on-chain truth. A bug here either:
 *     - drops valid mismatches → fund mis-display without alert
 *     - drops valid matches → UI stuck on "resolving" forever
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type DuelResolvedLog,
  extractAndVerifyDuelLog,
  type SkipEvent,
} from './duel-log-verifier';

// ─── Arbitrary helpers ─────────────────────────────────────────────────

function addressFromSeed(n: number): `0x${string}` {
  const hex = n.toString(16).padStart(40, '0').slice(0, 40);
  return `0x${hex}` as `0x${string}`;
}

const arbAddress = fc.integer({ min: 1, max: 100_000 }).map(addressFromSeed);
const arbDuelId = fc.bigInt({ min: 1n, max: 1_000_000n });
const arbPrize = fc.bigInt({ min: 0n, max: 10_000_000_000_000n });
const arbSeed = fc.bigInt({ min: 0n, max: 2n ** 64n - 1n });
const arbGameType = fc.integer({ min: 0, max: 4 });

/** Well-formed log for a given duelId + winner. Other fields are arbitrary. */
function arbWellFormedLog(
  duelId: bigint,
  winner: `0x${string}`,
): fc.Arbitrary<DuelResolvedLog> {
  return fc.tuple(arbPrize, arbSeed, arbGameType).map(([prize, seed, gameType]) => ({
    args: { duelId, winner, prize, seed, gameType },
  }));
}

/**
 * Arbitrary partial log: at least one of (winner, prize, seed, gameType) is
 * missing. Used to assert `INV-VerifierIgnoresIncompleteLogs`.
 */
const arbIncompleteLog: fc.Arbitrary<DuelResolvedLog> = fc
  .tuple(
    arbDuelId,
    fc.option(arbAddress, { nil: undefined }),
    fc.option(arbPrize, { nil: undefined }),
    fc.option(arbSeed, { nil: undefined }),
    fc.option(arbGameType, { nil: undefined }),
  )
  .filter(
    ([, winner, prize, seed, gameType]) =>
      winner === undefined ||
      prize === undefined ||
      seed === undefined ||
      gameType === undefined,
  )
  .map(
    ([duelId, winner, prize, seed, gameType]): DuelResolvedLog => ({
      args: { duelId, winner, prize, seed, gameType },
    }),
  );

describe('DuelLogVerifier · property-based invariants', () => {
  // ─── INV-VerifierMismatchOnDifferentWinners ───────────────────────────
  //
  // Any well-formed log whose `winner` differs from `wsWinner` (after
  // case-folding) MUST yield `state: 'mismatch'`. The verifiedResult MUST
  // contain the chain winner — never the WS hint.
  //
  // Why it matters: Sentry alerts and UI banners depend on this state.
  // Returning 'verified' on a mismatch would silently mask a fund-loss
  // adjacent disagreement.
  //
  // Single fc.property → preserves shrinking precision (R1 H1 fix).

  it('INV-VerifierMismatchOnDifferentWinners — disagreeing winners yield mismatch with chain truth', () => {
    fc.assert(
      fc.property(
        arbDuelId,
        arbAddress,
        arbAddress,
        arbPrize,
        arbSeed,
        arbGameType,
        (duelId, chainWinner, wsHintSource, prize, seed, gameType) => {
          // Force disagreement: derive the WS hint from a different address seed.
          const wsWinner: `0x${string}` =
            chainWinner.toLowerCase() === wsHintSource.toLowerCase()
              ? // collision unlikely under arbAddress range, but guard anyway
                addressFromSeed(99_999)
              : wsHintSource;
          const log: DuelResolvedLog = {
            args: { duelId, winner: chainWinner, prize, seed, gameType },
          };
          const outcome = extractAndVerifyDuelLog([log], duelId, wsWinner);
          expect(outcome).not.toBeNull();
          if (!outcome) return;
          expect(outcome.state).toBe('mismatch');
          expect(outcome.verifiedResult.winner).toBe(chainWinner);
          expect(outcome.verifiedResult.winner.toLowerCase()).not.toBe(wsWinner.toLowerCase());
        },
      ),
      { numRuns: 25 },
    );
  });

  // ─── INV-VerifierVerifiedOnSameWinnerCaseInsensitive ──────────────────
  //
  // When chain winner equals wsWinner under case-folding, outcome is
  // 'verified'. Wagmi/viem may emit checksummed (mixed-case) addresses
  // while WS payloads may be lowercase — the comparison MUST be canonical.
  // The undefined-wsWinner branch (no hint) ALSO yields 'verified' for any
  // well-formed log, since there is nothing to disagree with.
  //
  // Why it matters: a case-sensitive comparison would generate a flood of
  // false-positive mismatches (Sentry fatal-level), drowning real alerts.
  //
  // L3 fix: case mutation is on the hex body only (preserves '0x' prefix),
  // matching real Wagmi/viem checksum output.

  it('INV-VerifierVerifiedOnSameWinnerCaseInsensitive — same address (any case) or undefined hint yields verified', () => {
    fc.assert(
      fc.property(
        arbDuelId,
        arbAddress,
        fc.boolean(),
        fc.boolean(),
        arbPrize,
        arbSeed,
        arbGameType,
        (duelId, chainWinner, wsHintProvided, upperCaseBody, prize, seed, gameType) => {
          const wsWinner: `0x${string}` | undefined = wsHintProvided
            ? upperCaseBody
              ? // Mutate hex body only — preserves '0x' prefix per real Wagmi shape
                (`0x${chainWinner.slice(2).toUpperCase()}` as `0x${string}`)
              : chainWinner
            : undefined;
          const log: DuelResolvedLog = {
            args: { duelId, winner: chainWinner, prize, seed, gameType },
          };
          const outcome = extractAndVerifyDuelLog([log], duelId, wsWinner);
          expect(outcome).not.toBeNull();
          if (!outcome) return;
          expect(outcome.state).toBe('verified');
          expect(outcome.verifiedResult.winner).toBe(chainWinner);
        },
      ),
      { numRuns: 25 },
    );
  });

  // ─── INV-VerifierIgnoresIncompleteLogs ────────────────────────────────
  //
  // Logs with any of (winner, prize, seed, gameType) missing MUST be
  // skipped. Skipping (not throwing) is the safe path because viem may
  // partially decode a log when ABI mismatches; the verifier should keep
  // walking the array rather than crash the WS handler.
  //
  // Also covers F4: when `args` itself is undefined (rare but possible on
  // full decode failure), the verifier MUST guard and skip — never throw.
  //
  // Why it matters: a TypeError thrown inside `useWatchContractEvent`
  // would be silently caught by Wagmi and the UI would stay stuck — the
  // exact failure mode FIX 4 in `useDuelOnChainResolver.ts` documents.

  it('INV-VerifierIgnoresIncompleteLogs — partial logs and missing-args logs yield null', () => {
    // Branch 1: partial-decode — some args fields missing
    fc.assert(
      fc.property(arbIncompleteLog, arbAddress, (log, wsWinner) => {
        const outcome = extractAndVerifyDuelLog([log], log.args!.duelId!, wsWinner);
        expect(outcome).toBeNull();
      }),
      { numRuns: 25 },
    );
    // Branch 2: missing-args wrapper entirely (F4)
    fc.assert(
      fc.property(arbDuelId, arbAddress, (duelId, wsWinner) => {
        const log: DuelResolvedLog = {} as DuelResolvedLog; // args undefined
        const outcome = extractAndVerifyDuelLog([log], duelId, wsWinner);
        expect(outcome).toBeNull();
      }),
      { numRuns: 10 },
    );
  });

  // ─── INV-VerifierFiltersUnrelatedDuelIds ──────────────────────────────
  //
  // Logs whose `duelId` differs from the watched id MUST NOT influence the
  // outcome — even when well-formed. This prevents cross-duel leakage when
  // multiple duels resolve in the same block (concurrent matchmaking).
  //
  // Why it matters: returning the wrong duel's data would attribute prize
  // and seed to the wrong context — Sentry would alert with stale info or
  // (worse) the UI would render a winner from another match.

  it('INV-VerifierFiltersUnrelatedDuelIds — logs for other duelIds are skipped', () => {
    fc.assert(
      fc.property(
        arbDuelId,
        arbDuelId,
        arbAddress,
        arbPrize,
        arbSeed,
        arbGameType,
        (watchedId, otherIdSource, chainWinner, prize, seed, gameType) => {
          const otherId = otherIdSource === watchedId ? watchedId + 1n : otherIdSource;
          const log: DuelResolvedLog = {
            args: { duelId: otherId, winner: chainWinner, prize, seed, gameType },
          };
          const outcome = extractAndVerifyDuelLog([log], watchedId, undefined);
          expect(outcome).toBeNull();
        },
      ),
      { numRuns: 25 },
    );
  });

  // ─── INV-VerifierWalksPastBadEntries (R1 H2) ──────────────────────────
  //
  // Mixed arrays: the verifier MUST walk past leading partial / unrelated
  // entries and resolve from the FIRST well-formed matching log. A
  // regression that replaces `continue` with `return null` would pass the
  // 4 single-log properties above — this property closes the gap.
  //
  // Also asserts that `onSkip` is called for partial-decode entries at the
  // watched duelId (observability contract — F3 fix).

  it('INV-VerifierWalksPastBadEntries — array of [stale, partial, valid] resolves to valid + emits skip events', () => {
    fc.assert(
      fc.property(
        arbDuelId,
        arbDuelId,
        arbAddress,
        arbPrize,
        arbSeed,
        arbGameType,
        (watchedId, otherIdSource, chainWinner, prize, seed, gameType) => {
          const otherId = otherIdSource === watchedId ? watchedId + 1n : otherIdSource;
          const stale: DuelResolvedLog = {
            args: { duelId: otherId, winner: chainWinner, prize, seed, gameType },
          };
          const partial: DuelResolvedLog = {
            args: {
              duelId: watchedId,
              // winner missing → partial decode AT watchedId
              prize,
              seed,
              gameType,
            },
          };
          const valid: DuelResolvedLog = {
            args: { duelId: watchedId, winner: chainWinner, prize, seed, gameType },
          };

          const skips: SkipEvent[] = [];
          const outcome = extractAndVerifyDuelLog(
            [stale, partial, valid],
            watchedId,
            undefined,
            (s) => skips.push(s),
          );

          // Must resolve from the valid (third) entry — `continue` semantics
          expect(outcome).not.toBeNull();
          if (!outcome) return;
          expect(outcome.state).toBe('verified');
          expect(outcome.verifiedResult.winner).toBe(chainWinner);

          // Stale (other duelId) is silently filtered — no skip emitted
          // Partial AT watchedId emits a skip with reason 'partial-decode'
          expect(skips).toHaveLength(1);
          expect(skips[0]?.reason).toBe('partial-decode');
          expect(skips[0]?.duelId).toBe(watchedId);
          expect(skips[0]?.missing).toContain('winner');
        },
      ),
      { numRuns: 25 },
    );
  });
});
