import { describe, expect, it } from 'vitest';
import { findTierParityIssues, type OnChainTier } from './tier-parity.js';
import { TIERS } from './tiers.js';

/** All shared tiers, active and matching — the "fully seeded, no drift" baseline. */
function onChainMatching(): OnChainTier[] {
  return TIERS.map((t) => ({ id: t.id, amount: t.entryAmount, feeBps: t.feeBps, active: true }));
}

describe('findTierParityIssues', () => {
  it('TP.1 — every active on-chain tier matches shared → no mismatches, no unseeded', () => {
    const result = findTierParityIssues(onChainMatching(), TIERS);
    expect(result.mismatches).toHaveLength(0);
    expect(result.unseeded).toHaveLength(0);
  });

  it('TP.2 — active on-chain tier with a wrong amount → amount mismatch', () => {
    const onChain = onChainMatching();
    onChain[0] = { ...onChain[0], amount: onChain[0].amount + 1n };
    const result = findTierParityIssues(onChain, TIERS);
    expect(result.mismatches).toContainEqual(
      expect.objectContaining({ id: 1, field: 'amount', expected: TIERS[0].entryAmount }),
    );
  });

  it('TP.3 — active on-chain tier with a wrong feeBps → feeBps mismatch', () => {
    const onChain = onChainMatching();
    onChain[1] = { ...onChain[1], feeBps: onChain[1].feeBps + 50 };
    const result = findTierParityIssues(onChain, TIERS);
    expect(result.mismatches).toContainEqual(
      expect.objectContaining({ id: 2, field: 'feeBps', expected: TIERS[1].feeBps }),
    );
  });

  it('TP.4 — inactive (unseeded) tier is reported as unseeded, NOT a mismatch', () => {
    const onChain = onChainMatching();
    onChain[3] = { id: 4, amount: 0n, feeBps: 0, active: false };
    const result = findTierParityIssues(onChain, TIERS);
    expect(result.mismatches).toHaveLength(0);
    expect(result.unseeded).toContainEqual(expect.objectContaining({ id: 4 }));
  });

  it('TP.5 — current Saigon reality (1-3 seeded+matching, 4-6 unseeded) → 0 mismatches, [4,5,6] unseeded', () => {
    const onChain: OnChainTier[] = TIERS.map((t) =>
      t.id <= 3
        ? { id: t.id, amount: t.entryAmount, feeBps: t.feeBps, active: true }
        : { id: t.id, amount: 0n, feeBps: 0, active: false },
    );
    const result = findTierParityIssues(onChain, TIERS);
    expect(result.mismatches).toHaveLength(0);
    expect(result.unseeded.map((u) => u.id)).toEqual([4, 5, 6]);
  });

  it('TP.6 — a missing on-chain entry (not returned at all) counts as unseeded', () => {
    const onChain = onChainMatching().filter((t) => t.id !== 5);
    const result = findTierParityIssues(onChain, TIERS);
    expect(result.unseeded.map((u) => u.id)).toEqual([5]);
  });
});
