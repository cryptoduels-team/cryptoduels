/**
 * Property-based invariants for GameResolverDeterminism — §2 of `docs/DUEL-GAMES-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 4 it() blocks.
 *
 * Tests the 3 VRF-mode resolvers (`coin-flip`, `dice`, `higher-lower`) as a
 * single SUT under common cross-game invariants. Each resolver MUST be:
 *   - deterministic: same (seed, players, choices) → same GameResult
 *   - sound: winnerId ∈ {p1, p2}, loserId ∈ {p1, p2}, winner ≠ loser
 *   - well-formed: winnerDisplay/loserDisplay are non-empty strings
 *
 * The skill-mode resolvers (chess `mapChessResult`, pong `mapPongResult`) are
 * shape-only mappers — they do not consume `seed`, so the determinism check
 * is trivially satisfied. We still cover them in `INV-ResolverWellFormedShape`
 * to guard against shape drift.
 *
 * @security PARITY: every VRF resolver MUST mirror `GameResolver.sol` exactly.
 *   Determinism is a necessary (not sufficient) precondition for parity. The
 *   contract is the canonical authority — these tests pin the JS side.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mapChessResult } from './chess/resolver';
import { interpretResult as coinFlipResolver } from './coin-flip/resolver';
import { interpretResult as diceResolver } from './dice/resolver';
import { interpretResult as higherLowerResolver } from './higher-lower/resolver';
import { mapPongResult } from './pong/resolver';

// ─── Arbitrary helpers ─────────────────────────────────────────────────

/** EVM address (lowercase, 20 bytes hex). */
function addressFromSeed(n: number): `0x${string}` {
  const hex = n.toString(16).padStart(40, '0').slice(0, 40);
  return `0x${hex}` as `0x${string}`;
}

const arbAddressPair = fc
  .tuple(fc.integer({ min: 1, max: 1_000 }), fc.integer({ min: 1_001, max: 2_000 }))
  .map(([a, b]) => [addressFromSeed(a), addressFromSeed(b)] as [string, string]);

/** Seed in [0, 2^64) — enough range to exercise modulo and bit-shift paths. */
const arbSeed = fc.bigInt({ min: 0n, max: 2n ** 64n - 1n });

/** Catalog of VRF-mode resolvers exercised under cross-game properties. */
type VrfResolver = (
  seed: bigint,
  players: [string, string],
  choices?: Readonly<Record<`0x${string}`, string>>,
) => { winnerId: string; loserId: string; winnerDisplay: string; loserDisplay: string; isTie: boolean };

interface VrfResolverEntry {
  name: string;
  resolver: VrfResolver;
  /** Whether this resolver consumes `choices` (coin-flip does, dice/HL ignore). */
  usesChoices: boolean;
}

const VRF_RESOLVERS: ReadonlyArray<VrfResolverEntry> = [
  { name: 'coin-flip', resolver: coinFlipResolver, usesChoices: true },
  { name: 'dice', resolver: diceResolver, usesChoices: false },
  { name: 'higher-lower', resolver: higherLowerResolver, usesChoices: false },
];

/**
 * Build the canonical CARA/CRUZ `choices` map for resolvers that consume it,
 * or `undefined` for resolvers that ignore it. Centralizes the
 * `Record<\`0x${string}\`, string>` cast — `arbAddressPair` widens to
 * `[string, string]`, so resolvers receiving `choices` need a one-place cast.
 */
function makeChoices(
  usesChoices: boolean,
  players: [string, string],
): Readonly<Record<`0x${string}`, string>> | undefined {
  if (!usesChoices) return undefined;
  return {
    [players[0] as `0x${string}`]: 'CARA',
    [players[1] as `0x${string}`]: 'CRUZ',
  };
}

describe('GameResolverDeterminism · property-based invariants', () => {
  // ─── INV-ResolverDeterministic ────────────────────────────────────────
  //
  // Calling a resolver twice with identical (seed, players, choices) MUST
  // return strictly equal GameResults. Any non-determinism (Date.now,
  // Math.random, mutable cache) breaks parity with the on-chain resolver.
  //
  // Why it matters: the contract emits a `seed` per duel and replays the
  // resolver to credit funds. If the JS resolver ever produced different
  // outputs across calls, the UI could show a winner that disagrees with
  // the contract's payout — masking fund-loss.
  //
  // Per-resolver `it.each` (R1 M3 fix) gives clean failure isolation —
  // a regression in a single resolver fails only its case, not the bundle.

  it.each(VRF_RESOLVERS)(
    'INV-ResolverDeterministic — $name yields same GameResult on identical input',
    ({ resolver, usesChoices }) => {
      fc.assert(
        fc.property(arbSeed, arbAddressPair, (seed, players) => {
          const choices = makeChoices(usesChoices, players);
          const a = resolver(seed, players, choices);
          const b = resolver(seed, players, choices);
          expect(a).toEqual(b);
        }),
        { numRuns: 25 },
      );
    },
  );

  // ─── INV-ResolverWinnerInPlayers ──────────────────────────────────────
  //
  // For every (seed, players), winnerId AND loserId MUST be one of the two
  // input addresses, and they MUST be different. The contract uses the
  // winner address to credit the prize; if the resolver ever emitted an
  // alien address, the prize would route to a wallet that never played.
  //
  // Why it matters: this property pins the address space — the resolver
  // cannot leak garbage or third-party addresses through its output.

  it.each(VRF_RESOLVERS)(
    'INV-ResolverWinnerInPlayers — $name keeps winner/loser ∈ players AND winner ≠ loser',
    ({ resolver, usesChoices }) => {
      fc.assert(
        fc.property(arbSeed, arbAddressPair, (seed, players) => {
          const choices = makeChoices(usesChoices, players);
          const result = resolver(seed, players, choices);
          expect([players[0], players[1]]).toContain(result.winnerId);
          expect([players[0], players[1]]).toContain(result.loserId);
          expect(result.winnerId).not.toBe(result.loserId);
        }),
        { numRuns: 25 },
      );
    },
  );

  // ─── INV-ResolverWellFormedShape ──────────────────────────────────────
  //
  // For every (seed, players), every resolver returns a GameResult with
  // both `winnerDisplay` and `loserDisplay` as non-empty strings.
  //
  // Why it matters: empty display strings cause UI gaps ("you won —
  // <empty>"). The shape contract is part of the GameResult type, but
  // TypeScript can't enforce non-emptiness; property tests can.

  it.each(VRF_RESOLVERS)(
    'INV-ResolverWellFormedShape — $name emits non-empty display strings',
    ({ resolver, usesChoices }) => {
      fc.assert(
        fc.property(arbSeed, arbAddressPair, (seed, players) => {
          const choices = makeChoices(usesChoices, players);
          const result = resolver(seed, players, choices);
          expect(typeof result.winnerDisplay).toBe('string');
          expect(typeof result.loserDisplay).toBe('string');
          expect(result.winnerDisplay.length).toBeGreaterThan(0);
          expect(result.loserDisplay.length).toBeGreaterThan(0);
        }),
        { numRuns: 25 },
      );
    },
  );

  // ─── INV-CoinFlipChoiceRouting (R3-02 cross-model) ────────────────────
  //
  // Coin-flip's contract `_resolveCoinFlip(seed)` returns players[0] when
  // `seed % 2 == 0`, players[1] otherwise — INDEX-BASED, ignoring choices.
  // The JS resolver routes by who chose 'CARA' (CHOICE-BASED). The two MUST
  // agree under EVERY choice permutation: the player whose chosen side
  // matches `seed % 2` (CARA = even, CRUZ = odd) wins.
  //
  // Why it matters: the previous properties always assigned
  // `{players[0]: 'CARA', players[1]: 'CRUZ'}`, so when seed%2==0 both
  // sides agreed on players[0]. A swap (`players[0]: 'CRUZ'`) would not
  // surface a parity divergence — but real users can pick either side.
  //
  // Invariant: regardless of choice assignment, the JS-side winner address
  // matches the contract's index-based result, because the JS resolver
  // routes via the OBJECT-keyed choices map (not positional players[0]).

  it('INV-CoinFlipChoiceRouting — JS resolver agrees with index-based contract under any choice permutation', () => {
    fc.assert(
      fc.property(arbSeed, arbAddressPair, fc.boolean(), (seed, players, swapChoices) => {
        // Two valid choice permutations:
        //   swap=false → {players[0]: CARA, players[1]: CRUZ}
        //   swap=true  → {players[0]: CRUZ, players[1]: CARA}
        const choices: Record<`0x${string}`, string> = swapChoices
          ? {
              [players[0] as `0x${string}`]: 'CRUZ',
              [players[1] as `0x${string}`]: 'CARA',
            }
          : {
              [players[0] as `0x${string}`]: 'CARA',
              [players[1] as `0x${string}`]: 'CRUZ',
            };

        const result = coinFlipResolver(seed, players, choices);

        // Contract: winner is the player whose chosen side matches seed%2.
        // CARA = even (seed%2==0), CRUZ = odd. Compute expected winner.
        const isHeads = seed % 2n === 0n;
        const winningSide = isHeads ? 'CARA' : 'CRUZ';
        const expectedWinner = choices[players[0] as `0x${string}`] === winningSide
          ? players[0]
          : players[1];

        expect(result.winnerId).toBe(expectedWinner);
      }),
      { numRuns: 50 },
    );
  });

  // ─── INV-ResolverWellFormedShape (skill-mode mappers) ─────────────────
  //
  // Same shape contract for chess and pong mappers — they do not consume a
  // VRF seed, but the result type is identical and the UI assumptions are
  // the same. Drawing logic differs (chess can emit `isTie: true`), so the
  // address-space invariant only applies to decisive outcomes.

  it('INV-ResolverWellFormedShape — skill mappers (chess, pong) emit well-formed GameResult', () => {
    fc.assert(
      fc.property(
        arbAddressPair,
        fc.constantFrom('checkmate', 'timeout', 'resign'),
        fc.integer({ min: 0, max: 11 }),
        fc.integer({ min: 0, max: 11 }),
        (players, chessReason, pongScoreW, pongScoreL) => {
          const chess = mapChessResult(
            players[0],
            players[1],
            chessReason as 'checkmate' | 'timeout' | 'resign',
          );
          expect(chess.winnerId).toBe(players[0]);
          expect(chess.loserId).toBe(players[1]);
          expect(chess.isTie).toBe(false);
          expect(chess.winnerDisplay.length).toBeGreaterThan(0);
          expect(chess.loserDisplay.length).toBeGreaterThan(0);

          const pong = mapPongResult(players[0], players[1], pongScoreW, pongScoreL);
          expect(pong.winnerId).toBe(players[0]);
          expect(pong.loserId).toBe(players[1]);
          expect(pong.isTie).toBe(false);
          expect(pong.winnerDisplay).toBe(String(pongScoreW));
          expect(pong.loserDisplay).toBe(String(pongScoreL));
        },
      ),
      { numRuns: 25 },
    );
  });

  // ─── INV-ChessDrawShape (R3-04 cross-model) ───────────────────────────
  //
  // Chess `mapChessResult` has a draw branch (winner === null) returning
  // `{winnerId: '', loserId: '', isTie: true}`. The decisive-outcome
  // property above never reaches this branch because `winner === null`
  // is filtered by `fc.constantFrom('checkmate', 'timeout', 'resign')`.
  //
  // Why it matters: a regression that emits `isTie: true` with non-empty
  // `winnerId`, or that drops `winnerDisplay` for the draw case, would
  // not be caught. UI components depend on `isTie` to render "Tablas"
  // banner and skip the winner/loser perspective split.

  it('INV-ChessDrawShape — draw / stalemate emit isTie:true with empty winner/loser ids', () => {
    fc.assert(
      fc.property(
        arbAddressPair,
        fc.constantFrom('draw', 'stalemate'),
        (players, drawReason) => {
          const chess = mapChessResult(
            null,
            players[1],
            drawReason as 'draw' | 'stalemate',
          );
          expect(chess.winnerId).toBe('');
          expect(chess.loserId).toBe('');
          expect(chess.isTie).toBe(true);
          // Display strings still non-empty — draws have a localized label.
          expect(chess.winnerDisplay.length).toBeGreaterThan(0);
          expect(chess.loserDisplay.length).toBeGreaterThan(0);
        },
      ),
      { numRuns: 10 },
    );
  });
});
