import { describe, expect, it } from 'vitest';
import { TIERS, calculatePrize } from './tiers';

describe('TIERS — registry invariants', () => {
  it('TIER-Count: registry holds exactly 6 tiers (Nano → Champion)', () => {
    expect(TIERS).toHaveLength(6);
  });

  it('TIER-IdsContiguous: ids are exactly [1..6] in order', () => {
    expect(TIERS.map((t) => t.id)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('TIER-NamesPresent: every tier has a non-empty name', () => {
    for (const tier of TIERS) {
      expect(tier.name.length).toBeGreaterThan(0);
    }
  });

  it('TIER-NamesUnique: tier names are unique', () => {
    const names = TIERS.map((t) => t.name);
    expect(new Set(names).size).toBe(TIERS.length);
  });

  it('TIER-AmountsPositive: every entryAmount > 0n', () => {
    for (const tier of TIERS) {
      expect(tier.entryAmount > 0n).toBe(true);
    }
  });

  it('TIER-AmountsAscending: entryAmount strictly ascends from Nano to Champion', () => {
    for (let i = 1; i < TIERS.length; i++) {
      expect(TIERS[i]!.entryAmount > TIERS[i - 1]!.entryAmount).toBe(true);
    }
  });

  it('TIER-FeeBpsBounded: every feeBps in [0, 10000]', () => {
    for (const tier of TIERS) {
      expect(tier.feeBps).toBeGreaterThanOrEqual(0);
      expect(tier.feeBps).toBeLessThanOrEqual(10000);
    }
  });

  it('TIER-Frozen: TIERS registry itself is frozen', () => {
    expect(Object.isFrozen(TIERS)).toBe(true);
  });

  it('TIER-FrozenDeep: every tier entry is individually frozen', () => {
    for (const tier of TIERS) {
      expect(Object.isFrozen(tier)).toBe(true);
    }
  });
});

describe('calculatePrize — example assertions against canonical tiers', () => {
  // Mirrors on-chain formula: fee = (2 * entryAmount * feeBps) / 10000.
  // These hard-coded expectations LOCK the contract — any drift in TIERS
  // (entry amounts or feeBps) will surface here before parity tests run
  // against the deployed Vault.

  it('Nano (1 USDC entry, 5%): prize = 1.9 USDC', () => {
    const nano = TIERS[0]!;
    expect(calculatePrize(nano)).toBe(1_900000n);
  });

  it('Micro (5 USDC entry, 4%): prize = 9.6 USDC', () => {
    const micro = TIERS[1]!;
    expect(calculatePrize(micro)).toBe(9_600000n);
  });

  it('Standard (10 USDC entry, 3.5%): prize = 19.3 USDC', () => {
    const std = TIERS[2]!;
    expect(calculatePrize(std)).toBe(19_300000n);
  });

  it('Pro (25 USDC entry, 3%): prize = 48.5 USDC', () => {
    const pro = TIERS[3]!;
    expect(calculatePrize(pro)).toBe(48_500000n);
  });

  it('Elite (50 USDC entry, 2.5%): prize = 97.5 USDC', () => {
    const elite = TIERS[4]!;
    expect(calculatePrize(elite)).toBe(97_500000n);
  });

  it('Champion (100 USDC entry, 2%): prize = 196 USDC', () => {
    const champ = TIERS[5]!;
    expect(calculatePrize(champ)).toBe(196_000000n);
  });
});

describe('calculatePrize — Solidity parity edge cases', () => {
  // These lock the boundary behavior that matters for fund safety.
  // BigInt division truncates toward zero, matching Solidity uint256.

  it('feeBps=0 → prize equals pot (no fee)', () => {
    const tier = { id: 99, name: 'ZeroFee', entryAmount: 10_000000n, feeBps: 0 };
    expect(calculatePrize(tier)).toBe(20_000000n); // pot = 2 * 10 USDC
  });

  it('feeBps=10000 → prize is 0 (100% fee)', () => {
    const tier = { id: 99, name: 'FullFee', entryAmount: 10_000000n, feeBps: 10000 };
    expect(calculatePrize(tier)).toBe(0n);
  });

  it('fee truncation matches Solidity — small pot with high feeBps', () => {
    // 1_000_000n * 2n * 9999n = 19_998_000_000n / 10000n = 1_999_800n (truncated)
    // Solidity does the same: uint256 truncation toward zero
    const tier = { id: 99, name: 'MicroTrunc', entryAmount: 1_000000n, feeBps: 9999 };
    const pot = 2_000000n;
    const expectedFee = (pot * 9999n) / 10000n; // 1_999_800n
    expect(calculatePrize(tier)).toBe(pot - expectedFee);
  });

  it('multiply-before-divide order is enforced — not (pot/10000)*bps', () => {
    // If someone accidentally reorders to (pot / 10000n) * BigInt(feeBps),
    // small pots would lose precision. This test locks the correct order.
    const tier = { id: 99, name: 'OrderLock', entryAmount: 3n, feeBps: 5000 };
    const pot = 6n;
    const correctFee = (pot * 5000n) / 10000n; // 3n (correct: 6*5000/10000 = 3)
    const wrongFee = (pot / 10000n) * 5000n; // 0n (wrong: 6/10000 = 0, 0*5000 = 0)
    expect(calculatePrize(tier)).toBe(pot - correctFee); // 3n
    expect(calculatePrize(tier)).not.toBe(pot - wrongFee); // would be 6n — wrong!
  });
});
