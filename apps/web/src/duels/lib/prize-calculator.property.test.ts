/**
 * Property-based invariants for DuelPrizeCalculator — §1 of `docs/DUEL-GAMES-CONSTITUTION.md`.
 * fast-check 4.7. 4 INV-X / 4 it() blocks.
 *
 * `calculateDuelPrize(entryAmount, feeBps)` mirrors the on-chain Vault formula:
 *   pot   = entryAmount * 2
 *   fee   = (pot * feeBps) / 10_000     (USDC 6-decimal BigInt division)
 *   prize = pot - fee
 *
 * @security CRITICAL: any drift between this function and the contract math
 *   produces fee miscalculation or prize underpayment — fund-loss adjacent.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { calculateDuelPrize } from './prize-calculator';

// USDC 6-decimal — keep arbitraries within realistic bounds.
// Max ~10M USDC entry => 10_000_000 * 1e6 = 1e13 wei units.
// fast-check default bigint range is unbounded; clamp explicitly.
const arbEntryAmount = fc.bigInt({ min: 0n, max: 10_000_000_000_000n });
// R3 FN-R3-03 cross-model: contract MAX_FEE_BPS = 1000 (10% hard cap).
// arbFeeBps clamped to [0, 1_000] — values above are unreachable on-chain.
const arbFeeBps = fc.bigInt({ min: 0n, max: 1_000n });

describe('DuelPrizeCalculator · property-based invariants', () => {
  // ─── INV-PrizePotEqualsTwiceEntry ─────────────────────────────────────
  //
  // The prize pool is ALWAYS 2× entryAmount — both players ante the same.
  // Why it matters: the contract assumes symmetric stakes; if pot ever
  // drifts to non-2×, the operator pays the gap from its own balance.

  it('INV-PrizePotEqualsTwiceEntry — pot is exactly 2 * entryAmount for any non-negative entry', () => {
    fc.assert(
      fc.property(arbEntryAmount, arbFeeBps, (entry, bps) => {
        const { pot } = calculateDuelPrize(entry, bps);
        expect(pot).toBe(entry * 2n);
      }),
      { numRuns: 25 },
    );
  });

  // ─── INV-PrizeFeeBoundedByPot ─────────────────────────────────────────
  //
  // fee ∈ [0, pot]. The contract caps feeBps at 10_000 (=100%); even at
  // the maximum, fee == pot, so prize is never negative.
  // Why it matters: a fee greater than pot would underflow `pot - fee`
  // (BigInt throws on negative subtraction here is allowed but semantically
  // it would mean the player owes the operator — never).

  it('INV-PrizeFeeBoundedByPot — 0 <= fee <= pot for any valid (entry, bps)', () => {
    fc.assert(
      fc.property(arbEntryAmount, arbFeeBps, (entry, bps) => {
        const { pot, fee } = calculateDuelPrize(entry, bps);
        expect(fee).toBeGreaterThanOrEqual(0n);
        expect(fee).toBeLessThanOrEqual(pot);
      }),
      { numRuns: 25 },
    );
  });

  // ─── INV-PrizeAccountingComplete ──────────────────────────────────────
  //
  // prize + fee == pot. No money is created, no money is lost — the only
  // BigInt operations are multiply + divide, and `prize = pot - fee` by
  // construction. The property guards against accidental rounding-tweaks
  // that would leak dust.
  // Why it matters: in the on-chain Vault this identity holds exactly
  // because of integer math; the frontend must report the same numbers.

  it('INV-PrizeAccountingComplete — prize + fee == pot for any valid (entry, bps)', () => {
    fc.assert(
      fc.property(arbEntryAmount, arbFeeBps, (entry, bps) => {
        const { pot, fee, prize } = calculateDuelPrize(entry, bps);
        expect(prize + fee).toBe(pot);
      }),
      { numRuns: 25 },
    );
  });

  // ─── INV-PrizeRangeGuards ─────────────────────────────────────────────
  //
  // Negative entry OR feeBps outside [0, 10_000] MUST throw RangeError.
  // The function is a frontend pure mirror of contract math; defensive
  // guards stop garbage from cascading into UI displays of "negative
  // prize" or "120% fee".
  // Why it matters: the WS layer is untrusted; if a malicious payload
  // ever propagates a negative entry into the calculator, throwing is
  // safer than silently displaying nonsense.

  it('INV-PrizeRangeGuards — negative entry or out-of-range bps throws RangeError', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          // Branch 1: negative entry
          fc.bigInt({ min: -10_000_000n, max: -1n }).map((entry) => ({ entry, bps: 100n })),
          // Branch 2: bps above MAX_FEE_BPS (1_000) — diverges from contract
          fc
            .bigInt({ min: 1_001n, max: 1_000_000n })
            .map((bps) => ({ entry: 1_000_000n, bps })),
          // Branch 3: negative bps
          fc
            .bigInt({ min: -1_000_000n, max: -1n })
            .map((bps) => ({ entry: 1_000_000n, bps })),
        ),
        ({ entry, bps }) => {
          expect(() => calculateDuelPrize(entry, bps)).toThrow(RangeError);
        },
      ),
      { numRuns: 25 },
    );
  });
});
