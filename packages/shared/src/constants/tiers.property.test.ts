import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { calculateSplit, type TierConfig } from './tiers';

/**
 * TIERS-PROPERTY-CONSTITUTION — calculateSplit invariants.
 *
 * `calculateSplit` is the single source of truth for prize math across the
 * client and the Vault contract. The on-chain formula is:
 *
 *     fee   = (2 * entryAmount * feeBps) / 10000   // truncating BigInt div
 *     prize = (2 * entryAmount) - fee
 *
 * These property tests verify that the TS implementation cannot drift from
 * that formula across the full BigInt input space — they are the runtime
 * counterpart of the parity test that will run against the deployed Vault
 * before mainnet.
 */

const arbTierConfig: fc.Arbitrary<TierConfig> = fc.record({
  id: fc.integer({ min: 0, max: 1000 }),
  name: fc.string({ minLength: 1, maxLength: 16 }),
  // Entry amounts up to 1_000_000 USDC (6-decimal) — well below Number 2^53 limit
  // (the contract handles up to 2^256 — testing across the full BigInt space is
  // overkill for this layer; the on-chain Solidity test covers that).
  entryAmount: fc.bigInt({ min: 1n, max: 1_000_000_000_000n }),
  // Realistic fee range — protocol caps at 10000 bps (100%).
  feeBps: fc.integer({ min: 0, max: 10000 }),
});

describe('INV-PrizeIsPotMinusFee — prize equals pot minus on-chain fee formula', () => {
  it('holds for every BigInt-safe tier shape', () => {
    fc.assert(
      fc.property(arbTierConfig, (tier) => {
        const pot = tier.entryAmount * 2n;
        const fee = (pot * BigInt(tier.feeBps)) / 10000n;
        expect(calculateSplit(tier.entryAmount, BigInt(tier.feeBps)).prize).toBe(pot - fee);
      }),
      { numRuns: 500 },
    );
  });
});

describe('INV-PrizeNonNegative — prize is never negative', () => {
  it('holds for every fee in [0, 10000] and every positive entry amount', () => {
    fc.assert(
      fc.property(arbTierConfig, (tier) => {
        expect(calculateSplit(tier.entryAmount, BigInt(tier.feeBps)).prize >= 0n).toBe(true);
      }),
      { numRuns: 500 },
    );
  });
});

describe('INV-PrizeBoundedByPot — prize lives in [0, pot] for every legal config', () => {
  // Important: BigInt division truncates. `(pot * feeBps) / 10000n` rounds toward zero,
  // so when `pot * feeBps < 10000n` the fee truncates to 0 and `prize == pot` even
  // though `feeBps > 0`. That is on-chain-faithful — Solidity does the same — so the
  // invariant is non-strict on both ends.
  it('0n <= prize <= pot for every (entryAmount, feeBps) in the legal range', () => {
    fc.assert(
      fc.property(arbTierConfig, (tier) => {
        const pot = tier.entryAmount * 2n;
        const prize = calculateSplit(tier.entryAmount, BigInt(tier.feeBps)).prize;
        expect(prize >= 0n).toBe(true);
        expect(prize <= pot).toBe(true);
      }),
      { numRuns: 500 },
    );
  });

  it('prize < pot whenever the fee actually rounds up to >= 1 unit', () => {
    // Strict inequality holds iff `(pot * feeBps) / 10000n >= 1n` (fee non-zero
    // after truncation). This guards against a regression where the formula
    // is replaced by one that silently zeroes out small fees beyond the
    // expected truncation point.
    const arbWithNonZeroFee = arbTierConfig.filter(
      (t) => (t.entryAmount * 2n * BigInt(t.feeBps)) / 10000n >= 1n,
    );
    fc.assert(
      fc.property(arbWithNonZeroFee, (tier) => {
        const pot = tier.entryAmount * 2n;
        expect(calculateSplit(tier.entryAmount, BigInt(tier.feeBps)).prize < pot).toBe(true);
      }),
      { numRuns: 500 },
    );
  });
});

describe('INV-PrizeMatchesOnChainFormula — BigInt-exact mirror of Vault contract', () => {
  // This is the most important property: the TS implementation MUST produce
  // identical bits to the Solidity implementation. Any divergence between
  // (a*b)/c and a*(b/c) ordering would manifest here at the bit level.
  it('uses (pot * bps) / 10000n order — never (pot / 10000n) * bps', () => {
    fc.assert(
      fc.property(arbTierConfig, (tier) => {
        const pot = tier.entryAmount * 2n;
        const correctFee = (pot * BigInt(tier.feeBps)) / 10000n; // matches Vault
        const wrongOrderFee = (pot / 10000n) * BigInt(tier.feeBps); // early truncation

        const calculated = calculateSplit(tier.entryAmount, BigInt(tier.feeBps)).prize;
        const correctPrize = pot - correctFee;
        const wrongPrize = pot - wrongOrderFee;

        // The function must compute the correct order.
        expect(calculated).toBe(correctPrize);

        // And when the two orders diverge (common case for non-trivial entries),
        // the function must NOT match the wrong order.
        if (correctFee !== wrongOrderFee) {
          expect(calculated).not.toBe(wrongPrize);
        }
      }),
      { numRuns: 500 },
    );
  });
});
