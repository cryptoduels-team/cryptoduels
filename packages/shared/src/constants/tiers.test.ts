import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, test } from 'vitest';
import { calculateSplit, TIERS } from './tiers';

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

describe('calculateSplit — example assertions against canonical tiers', () => {
  // Mirrors on-chain formula: fee = (2 * entryAmount * feeBps) / 10000.
  // These hard-coded expectations LOCK the contract — any drift in TIERS
  // (entry amounts or feeBps) will surface here before parity tests run
  // against the deployed Vault.

  const canonicalTests = [
    { name: 'Nano', prize: 1_800000n },
    { name: 'Micro', prize: 9_400000n },
    { name: 'Standard', prize: 19_000000n },
    { name: 'Pro', prize: 48_000000n },
    { name: 'Elite', prize: 97_000000n },
    { name: 'Champion', prize: 195_000000n },
  ] as const;

  test.each(canonicalTests)('$name tier: prize locks at expected value', ({ name, prize }) => {
    const tier = TIERS.find((t) => t.name === name);
    expect(tier).toBeDefined();
    expect(calculateSplit(tier!.entryAmount, BigInt(tier!.feeBps)).prize).toBe(prize);
  });
});

describe('calculateSplit — Solidity parity edge cases', () => {
  // These lock the boundary behavior that matters for fund safety.
  // BigInt division truncates toward zero, matching Solidity uint256.

  it('feeBps=0 → prize equals pot (no fee)', () => {
    const tier = { id: 99, name: 'ZeroFee', entryAmount: 10_000000n, feeBps: 0 };
    expect(calculateSplit(tier.entryAmount, BigInt(tier.feeBps)).prize).toBe(20_000000n); // pot = 2 * 10 USDC
  });

  it('feeBps=10000 → prize is 0 (100% fee)', () => {
    const tier = { id: 99, name: 'FullFee', entryAmount: 10_000000n, feeBps: 10000 };
    expect(calculateSplit(tier.entryAmount, BigInt(tier.feeBps)).prize).toBe(0n);
  });

  it('fee truncation matches Solidity — small pot with high feeBps', () => {
    // 1_000_000n * 2n * 9999n = 19_998_000_000n / 10000n = 1_999_800n (truncated)
    // Solidity does the same: uint256 truncation toward zero
    const tier = { id: 99, name: 'MicroTrunc', entryAmount: 1_000000n, feeBps: 9999 };
    const pot = 2_000000n;
    const expectedFee = (pot * 9999n) / 10000n; // 1_999_800n
    expect(calculateSplit(tier.entryAmount, BigInt(tier.feeBps)).prize).toBe(pot - expectedFee);
  });

  it('multiply-before-divide order is enforced — not (pot/10000)*bps', () => {
    // If someone accidentally reorders to (pot / 10000n) * BigInt(feeBps),
    // small pots would lose precision. This test locks the correct order.
    const tier = { id: 99, name: 'OrderLock', entryAmount: 3n, feeBps: 5000 };
    const pot = 6n;
    const correctFee = (pot * 5000n) / 10000n; // 3n (correct: 6*5000/10000 = 3)
    const wrongFee = (pot / 10000n) * 5000n; // 0n (wrong: 6/10000 = 0, 0*5000 = 0)
    expect(calculateSplit(tier.entryAmount, BigInt(tier.feeBps)).prize).toBe(pot - correctFee); // 3n
    expect(calculateSplit(tier.entryAmount, BigInt(tier.feeBps)).prize).not.toBe(pot - wrongFee); // would be 6n — wrong!
  });
});

describe('TIERS — parity with the canonical table in docs/product/SPEC.md §4.1', () => {
  // SPEC.md is the normative source ("Tabla canónica. Ningún otro documento
  // puede repetir estos números"). TIERS mirrors it. Nothing verified the
  // mirror, and the BDD feature file drifted for months because of exactly
  // that gap: it still asserted the pre-#1483 schedule. This test reads the
  // document and fails if the two disagree, so the drift has to be paid at
  // the moment someone edits either side.
  const specPath = join(__dirname, '../../../../docs/product/SPEC.md');

  function specTierRows(): Array<{ id: number; name: string; entry: number; bps: number }> {
    const text = readFileSync(specPath, 'utf-8');
    const rows: Array<{ id: number; name: string; entry: number; bps: number }> = [];
    for (const line of text.split('\n')) {
      // | 3 | Standard | 10 | 500 | 1,00 | 20 | 19,00 |
      const m = line.match(/^\|\s*(\d+)\s*\|\s*([A-Za-z]+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|/);
      if (!m) continue;
      rows.push({ id: Number(m[1]), name: m[2], entry: Number(m[3]), bps: Number(m[4]) });
    }
    return rows;
  }

  it('SPEC-Parity: every tier matches the canonical table row for row', () => {
    const spec = specTierRows();
    // Guard against the parse silently matching nothing and passing vacuously.
    expect(spec.length).toBe(6);
    expect(spec.map((r) => r.id)).toEqual(TIERS.map((t) => t.id));

    for (const [i, tier] of TIERS.entries()) {
      const row = spec[i];
      expect(row.name, `tier ${tier.id} name`).toBe(tier.name);
      // SPEC lists the entry in whole USDC; TIERS stores 6-decimal units.
      expect(BigInt(row.entry) * 1_000_000n, `tier ${tier.id} entryAmount`).toBe(tier.entryAmount);
      expect(row.bps, `tier ${tier.id} feeBps`).toBe(tier.feeBps);
    }
  });
});
