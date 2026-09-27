/**
 * Property-based invariants for GameResolverDeterminism — §2 of `docs/constitutions/DUEL-GAMES-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 4 it() blocks.
 *
 * Tests the 3 VRF-mode resolvers (`coin-flip`, `dice`, `higher-lower`) as a
 * single SUT under common cross-game invariants. Each resolver MUST be:
 *   - deterministic: same (seed, players) → same GameResult
 *   - sound: winnerId ∈ {p1, p2}, loserId ∈ {p1, p2}, winner ≠ loser
 *   - well-formed: winnerDisplay/loserDisplay are non-empty strings
 *   - parity: matches the shared canonical GamePluginRegistry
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

import { createDefaultRegistry } from '@cryptoduels/shared/src/types/game-plugin';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mapChessResult } from './chess/resolver';
import { interpretResult as coinFlipResolver } from './coin-flip/resolver';
import { interpretResult as diceResolver } from './dice/resolver';
import { interpretResult as higherLowerResolver } from './higher-lower/resolver';
import { mapPongResult } from './pong/resolver';

const registry = createDefaultRegistry();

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
) => {
  winnerId: string;
  loserId: string;
  winnerDisplay: string;
  loserDisplay: string;
  isTie: boolean;
};

const VRF_RESOLVERS: ReadonlyArray<{ name: string; resolver: VrfResolver }> = [
  { name: 'coin-flip', resolver: coinFlipResolver },
  { name: 'dice', resolver: diceResolver },
  { name: 'higher-lower', resolver: higherLowerResolver },
];

describe('GameResolverDeterminism · property-based invariants', () => {
  // ─── INV-ResolverDeterministic ────────────────────────────────────────
  //
  // Calling a resolver twice with identical (seed, players) MUST
  // return strictly equal GameResults. Any non-determinism (Date.now,
  // Math.random, mutable cache) breaks parity with the on-chain resolver.

  it.each(VRF_RESOLVERS)(
    'INV-ResolverDeterministic — $name yields same GameResult on identical input',
    ({ resolver }) => {
      fc.assert(
        fc.property(arbSeed, arbAddressPair, (seed, players) => {
          const a = resolver(seed, players);
          const b = resolver(seed, players);
          expect(a).toEqual(b);
        }),
        { numRuns: 25 },
      );
    },
  );

  // ─── INV-ResolverWinnerInPlayers ──────────────────────────────────────
  //
  // For every (seed, players), winnerId AND loserId MUST be one of the two
  // input addresses, and they MUST be different.

  it.each(VRF_RESOLVERS)(
    'INV-ResolverWinnerInPlayers — $name keeps winner/loser ∈ players AND winner ≠ loser',
    ({ resolver }) => {
      fc.assert(
        fc.property(arbSeed, arbAddressPair, (seed, players) => {
          const result = resolver(seed, players);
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

  it.each(VRF_RESOLVERS)(
    'INV-ResolverWellFormedShape — $name emits non-empty display strings',
    ({ resolver }) => {
      fc.assert(
        fc.property(arbSeed, arbAddressPair, (seed, players) => {
          const result = resolver(seed, players);
          expect(typeof result.winnerDisplay).toBe('string');
          expect(typeof result.loserDisplay).toBe('string');
          expect(result.winnerDisplay.length).toBeGreaterThan(0);
          expect(result.loserDisplay.length).toBeGreaterThan(0);
        }),
        { numRuns: 25 },
      );
    },
  );

  // ─── INV-ResolverParity — frontend matches shared canonical registry ──
  //
  // The frontend resolvers MUST produce identical results to the
  // GamePluginRegistry which is the single source of truth.
  //
  // Why it matters: this invariant catches drift between the per-game
  // resolver implementations and the canonical shared implementation.
  // Any manual tweak to the resolver math that diverges from the registry
  // breaks parity and is caught here.

  it('INV-ResolverParity — all VRF resolvers match the shared canonical registry', () => {
    fc.assert(
      fc.property(arbSeed, arbAddressPair, (seed, players) => {
        // Coin flip
        const cfResult = coinFlipResolver(seed, players);
        const cfExpectedWinner = registry.resolve(
          0,
          seed,
          players[0] as `0x${string}`,
          players[1] as `0x${string}`,
        );
        expect(cfResult.winnerId).toBe(cfExpectedWinner);

        // Dice
        const diceResult = diceResolver(seed, players);
        const diceExpectedWinner = registry.resolve(
          1,
          seed,
          players[0] as `0x${string}`,
          players[1] as `0x${string}`,
        );
        expect(diceResult.winnerId).toBe(diceExpectedWinner);

        // Higher/Lower
        const hlResult = higherLowerResolver(seed, players);
        const hlExpectedWinner = registry.resolve(
          2,
          seed,
          players[0] as `0x${string}`,
          players[1] as `0x${string}`,
        );
        expect(hlResult.winnerId).toBe(hlExpectedWinner);
      }),
      { numRuns: 50 },
    );
  });

  // ─── INV-ResolverNoTies — contract guarantees no ties ─────────────────
  //
  // The contract enforces distinct pairs for dice and higher/lower,
  // and a deterministic face+holder for coin flip — ties are impossible.

  it('INV-ResolverNoTies — all VRF resolvers always return isTie: false', () => {
    fc.assert(
      fc.property(arbSeed, arbAddressPair, (seed, players) => {
        expect(coinFlipResolver(seed, players).isTie).toBe(false);
        expect(diceResolver(seed, players).isTie).toBe(false);
        expect(higherLowerResolver(seed, players).isTie).toBe(false);
      }),
      { numRuns: 50 },
    );
  });

  // ─── INV-ResolverWellFormedShape (skill-mode mappers) ─────────────────
  //
  // Same shape contract for chess and pong mappers — they do not consume a
  // VRF seed, but the result type is identical and the UI assumptions are
  // the same.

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
  // `{winnerId: '', loserId: '', isTie: true}`.

  it('INV-ChessDrawShape — draw / stalemate emit isTie:true with empty winner/loser ids', () => {
    fc.assert(
      fc.property(arbAddressPair, fc.constantFrom('draw', 'stalemate'), (players, drawReason) => {
        const chess = mapChessResult(null, players[1], drawReason as 'draw' | 'stalemate');
        expect(chess.winnerId).toBe('');
        expect(chess.loserId).toBe('');
        expect(chess.isTie).toBe(true);
        // Display strings still non-empty — draws have a localized label.
        expect(chess.winnerDisplay.length).toBeGreaterThan(0);
        expect(chess.loserDisplay.length).toBeGreaterThan(0);
      }),
      { numRuns: 10 },
    );
  });
});
