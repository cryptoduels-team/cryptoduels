export interface TierConfig {
  readonly id: number;
  readonly name: string;
  readonly entryAmount: bigint;
  readonly feeBps: number;
}

export const TIERS: readonly TierConfig[] = Object.freeze([
  Object.freeze({ id: 1, name: 'Nano', entryAmount: 1_000000n, feeBps: 1_000 }),
  Object.freeze({ id: 2, name: 'Micro', entryAmount: 5_000000n, feeBps: 600 }),
  Object.freeze({ id: 3, name: 'Standard', entryAmount: 10_000000n, feeBps: 500 }),
  Object.freeze({ id: 4, name: 'Pro', entryAmount: 25_000000n, feeBps: 400 }),
  Object.freeze({ id: 5, name: 'Elite', entryAmount: 50_000000n, feeBps: 300 }),
  Object.freeze({ id: 6, name: 'Champion', entryAmount: 100_000000n, feeBps: 250 }),
] as const satisfies readonly TierConfig[]);

/**
 * Hard cap on the fee, in basis points. Mirrors
 * `CryptoDuelsVaultAdmin.sol`: `uint16 public constant MAX_FEE_BPS = 1000;`.
 *
 * Lives here rather than in the web app because it is a protocol constant, not
 * a UI concern: the contract reverts `setTier()` above it, so any consumer that
 * validates against a different number is wrong. `fee-cap-parity.test.ts` reads
 * the Solidity source and fails if the two drift.
 */
export const MAX_FEE_BPS = 1_000n;

/**
 * The pot/fee/prize split for one duel, from the raw amounts.
 *
 * This is the single implementation of the fee formula. The web app's
 * `calculateDuelPrize(...)` delegates to it, so there is one place where the
 * arithmetic lives and one place to change if the contract ever changes.
 *
 * Multiply before divide: `(pot / 10000) * bps` truncates small pots to zero.
 */
export function calculateSplit(
  entryAmount: bigint,
  feeBps: bigint,
): { pot: bigint; fee: bigint; prize: bigint } {
  const pot = entryAmount * 2n;
  const fee = (pot * feeBps) / 10_000n;
  return { pot, fee, prize: pot - fee };
}

/**
 * Prize for a tier. A thin wrapper over `calculateSplit` so the tier-level
 * caller does not repeat the arithmetic — the worker's integration test uses
 * this as its oracle against the real resolver.
 */
export function calculatePrize(tier: TierConfig): bigint {
  return calculateSplit(tier.entryAmount, BigInt(tier.feeBps)).prize;
}
