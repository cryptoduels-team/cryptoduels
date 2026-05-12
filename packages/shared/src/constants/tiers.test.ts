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
