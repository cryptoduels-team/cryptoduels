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
          const choices = usesChoices
            ? ({
                [players[0] as `0x${string}`]: 'CARA',
                [players[1] as `0x${string}`]: 'CRUZ',
              } as Record<`0x${string}`, string>)
            : undefined;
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
          const choices = usesChoices
            ? ({
                [players[0] as `0x${string}`]: 'CARA',
                [players[1] as `0x${string}`]: 'CRUZ',
              } as Record<`0x${string}`, string>)
            : undefined;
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
          const choices = usesChoices
            ? ({
                [players[0] as `0x${string}`]: 'CARA',
                [players[1] as `0x${string}`]: 'CRUZ',
              } as Record<`0x${string}`, string>)
            : undefined;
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
});
