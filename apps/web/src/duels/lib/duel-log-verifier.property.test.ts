/**
 * Property-based invariants for DuelLogVerifier — §3 of `docs/DUEL-GAMES-CONSTITUTION.md`.
 * fast-check 4.7. 4 INV-X / 4 it() blocks.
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
const arbIncompleteLog = fc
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

  it('INV-VerifierMismatchOnDifferentWinners — disagreeing winners yield mismatch with chain truth', () => {
    fc.assert(
      fc.property(
        arbDuelId,
        fc
          .tuple(arbAddress, arbAddress)
          .filter(([a, b]) => a.toLowerCase() !== b.toLowerCase()),
        (duelId, [chainWinner, wsWinner]) => {
          return fc.assert(
            fc.property(arbWellFormedLog(duelId, chainWinner), (log) => {
              const outcome = extractAndVerifyDuelLog([log], duelId, wsWinner);
              expect(outcome).not.toBeNull();
              if (!outcome) return;
              expect(outcome.state).toBe('mismatch');
              expect(outcome.verifiedResult.winner).toBe(chainWinner);
              expect(outcome.verifiedResult.winner).not.toBe(wsWinner);
            }),
            { numRuns: 5 },
          );
        },
      ),
      { numRuns: 10 },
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

  it('INV-VerifierVerifiedOnSameWinnerCaseInsensitive — same address (any case) or undefined hint yields verified', () => {
    fc.assert(
      fc.property(
        arbDuelId,
        arbAddress,
        // WS hint may be undefined OR a case-mutated copy of the chain winner.
        fc.boolean(),
        fc.boolean(),
        (duelId, chainWinner, wsHintProvided, upperCase) => {
          const wsWinner = wsHintProvided
            ? upperCase
              ? (chainWinner.toUpperCase() as `0x${string}`)
              : chainWinner
            : undefined;
          return fc.assert(
            fc.property(arbWellFormedLog(duelId, chainWinner), (log) => {
              const outcome = extractAndVerifyDuelLog([log], duelId, wsWinner);
              expect(outcome).not.toBeNull();
              if (!outcome) return;
              expect(outcome.state).toBe('verified');
              expect(outcome.verifiedResult.winner).toBe(chainWinner);
            }),
            { numRuns: 5 },
          );
        },
      ),
      { numRuns: 10 },
    );
  });

  // ─── INV-VerifierIgnoresIncompleteLogs ────────────────────────────────
  //
  // Logs with any of (winner, prize, seed, gameType) missing MUST be
  // skipped. Skipping (not throwing) is the safe path because viem may
  // partially decode a log when ABI mismatches; the verifier should keep
  // walking the array rather than crash the WS handler.
  //
  // Why it matters: a TypeError thrown inside `useWatchContractEvent`
  // would be silently caught by Wagmi and the UI would stay stuck — the
  // exact failure mode FIX 4 in `useDuelOnChainResolver.ts` documents.

  it('INV-VerifierIgnoresIncompleteLogs — partial logs yield null (no mismatch, no verified)', () => {
    fc.assert(
      fc.property(arbIncompleteLog, arbAddress, (log, wsWinner) => {
        // The log's duelId may match or not — in either case, an incomplete
        // matching log must be skipped. We force a match to exercise the
        // completeness branch directly.
        const matchingLog: DuelResolvedLog = {
          args: { ...log.args, duelId: log.args.duelId },
        };
        const outcome = extractAndVerifyDuelLog([matchingLog], log.args.duelId!, wsWinner);
        expect(outcome).toBeNull();
      }),
      { numRuns: 25 },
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
        fc
          .tuple(arbDuelId, arbDuelId)
          .filter(([a, b]) => a !== b),
        arbAddress,
        ([watchedId, otherId], chainWinner) => {
          return fc.assert(
            fc.property(arbWellFormedLog(otherId, chainWinner), (log) => {
              const outcome = extractAndVerifyDuelLog([log], watchedId, undefined);
              expect(outcome).toBeNull();
            }),
            { numRuns: 5 },
          );
        },
      ),
      { numRuns: 10 },
    );
  });
});
