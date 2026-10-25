import { TIERS } from '@cryptoduels/shared/constants/tiers';

/**
 * The tier these specs play on, read from the product table.
 *
 * Every money assertion in a Saigon spec is a claim about what the deployed vault
 * charges. That number lives in `packages/shared/src/constants/tiers.ts`, which is
 * also what `configure-tiers.ts` writes on chain and what `check-tier-parity`
 * verifies — so a spec that copies a fee into a constant is asserting against a
 * second, unverified truth.
 *
 * This happened for real: three specs pinned `5 %` while the smooth ladder set tier 1
 * to `10 %` (measured on chain: `feeBps 1000`). Their prize math assertions were
 * comparing the vault against a fee the vault no longer charges, and would have
 * failed on the first duel that resolved — a test defect that looks exactly like a
 * product defect.
 *
 * `e2e-integration/` is excluded from biome, so nothing else keeps these numbers
 * honest. The guard is `tier-config-in-specs.test.ts`.
 */
export const SAIGON_TIER = (() => {
  const tier = TIERS.find((candidate) => candidate.id === 1);
  if (!tier) {
    throw new Error('the shared tier table must define tier 1 — specs assert against it');
  }
  return {
    id: tier.id,
    /** Entry amount in USDC atoms (6 decimals), exactly as the contract stores it. */
    amount: tier.entryAmount,
    /** Fee in basis points, as the contract stores it. */
    feeBps: tier.feeBps,
    /** Pot for a two-player duel: both sides put in the entry amount. */
    pot: tier.entryAmount * 2n,
    /** Fee the vault takes from that pot. Derived, never written by hand. */
    expectedFee: (tier.entryAmount * 2n * BigInt(tier.feeBps)) / 10_000n,
    /** What the winner receives. */
    expectedPrize: tier.entryAmount * 2n - (tier.entryAmount * 2n * BigInt(tier.feeBps)) / 10_000n,
  };
})();

/** A deposit with visible headroom above one entry, so funding is never the failure. */
export const SAIGON_DEPOSIT_PER_PLAYER = SAIGON_TIER.amount * 20n;
