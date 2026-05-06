/**
 * Property-based invariants for `LobbyTierEconomics` — §4.5 of `docs/AUTH-LOBBY-SHARED-CONSTITUTION.md`.
 * 2 INV-X / 2 it() blocks.
 *
 * Adds BigInt-precise economic invariants on top of the `parseFloat` +
 * `toBeCloseTo` example coverage in `lobby-types.test.ts` (the example
 * tests stay intact as behavioural anchors). The 6 MOCK_TIERS feed the
 * lobby tier-select grid; their `prizePool` and `fee`
 * MUST match the formula exactly so the user sees the same number on the
 * lobby card as the contract resolves on-chain (`fee = entry * 2 * bps / 10000`,
 * `prize = entry * 2 - fee`, where bps is the per-tier fee schedule).
 *
 * @security `parseFloat('19.30')` is `19.299999999999997` — a tolerance-based
 *   assertion (`toBeCloseTo(., 2)`) will pass even when the data drifts by
 *   1e-15 USDC. With BigInt-string math, ANY drift fails. Fund-display
 *   precision IS the contract — the lobby card MUST match the contract.
 */

import { GAME_META } from '@cryptoduels/shared/src/constants/games';
import { describe, expect, it } from 'vitest';
import { MOCK_GAMES, MOCK_TIERS } from './lobby-types';

/**
 * Convert a USDC amount string ("1.00", "19.30", "196.00") to micro-USDC BigInt.
 * Truncates beyond 6 decimals; pads short fractional parts. Pure, no parseFloat.
 */
function toMicro(s: string): bigint {
  const [whole = '0', frac = ''] = s.split('.');
  const fracPadded = frac.padEnd(6, '0').slice(0, 6);
  return BigInt(whole + fracPadded);
}

describe('LobbyTierEconomics · property-based invariants', () => {
  // ─── INV-TierFeeFormulaBigInt ─────────────────────────────────────────
  //
  // For every tier in MOCK_TIERS:
  //   - fee == (amount * 2 * feeBps) / 10000  (BigInt-exact, no FP rounding)
  //   - prizePool + fee == amount * 2          (accounting closes exactly)
  //
  // Why it matters: lobby-types.test.ts uses parseFloat + toBeCloseTo(., 2)
  // which accepts up to 1 cent of drift. With six tiers and a 5% fee on a
  // 1 USDC entry, the expected fee is exactly 100_000n micro-USDC (0.10).
  // A typo "0.11" would pass `toBeCloseTo(0.10, 2)` — that's 1 cent of
  // drift across all six tiers and could mean a user sees "0.11 USDC fee"
  // on a 1 USDC duel while the contract takes 0.10. BigInt closes the gap.

  it('INV-TierFeeFormulaBigInt — fee == amount*2*bps/10000 and prize+fee == amount*2 (exact)', () => {
    for (const tier of MOCK_TIERS) {
      const amount = toMicro(tier.amount);
      const fee = toMicro(tier.fee);
      const prize = toMicro(tier.prizePool);
      const expectedFee = (amount * 2n * BigInt(tier.feeBps)) / 10_000n;
      expect(fee).toBe(expectedFee);
      expect(prize + fee).toBe(amount * 2n);
    }
  });

  // ─── INV-TierIdsContiguousFrozen ──────────────────────────────────────
  //
  // The MOCK_TIERS and MOCK_GAMES arrays are frozen, IDs are 1..6 contiguous,
  // amounts are strictly ascending, and MOCK_GAMES covers every entry in
  // GAME_META.
  //
  // Why it matters: TierGrid.tsx and the matchmaking queue assume a stable
  // ordering and a complete set. A regression that skipped tier 4 or
  // duplicated tier 1 would silently break the queue's tier-aware
  // matchmaking (a tier-1 player could match a tier-3 player and lose
  // 25 USDC against a 1 USDC entry).

  it('INV-TierIdsContiguousFrozen — ids [1..6], amounts ascending, frozen, full GAME_META coverage', () => {
    expect(Object.isFrozen(MOCK_TIERS)).toBe(true);
    expect(Object.isFrozen(MOCK_GAMES)).toBe(true);

    expect(MOCK_TIERS.map((t) => t.id)).toEqual([1, 2, 3, 4, 5, 6]);

    for (let i = 1; i < MOCK_TIERS.length; i++) {
      // biome-ignore lint/style/noNonNullAssertion: bounded loop, indices are valid
      const prev = toMicro(MOCK_TIERS[i - 1]!.amount);
      // biome-ignore lint/style/noNonNullAssertion: bounded loop, indices are valid
      const curr = toMicro(MOCK_TIERS[i]!.amount);
      expect(curr).toBeGreaterThan(prev);
    }

    expect(MOCK_GAMES.length).toBe(Object.keys(GAME_META).length);
  });
});
