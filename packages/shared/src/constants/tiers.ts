export interface TierConfig {
  readonly id: number;
  readonly name: string;
  readonly entryAmount: bigint;
  readonly feeBps: number;
}

export const TIERS: readonly TierConfig[] = Object.freeze([
  Object.freeze({ id: 1, name: 'Nano', entryAmount: 1_000000n, feeBps: 1_000 }),
  Object.freeze({ id: 2, name: 'Micro', entryAmount: 5_000000n, feeBps: 400 }),
  Object.freeze({ id: 3, name: 'Standard', entryAmount: 10_000000n, feeBps: 350 }),
  Object.freeze({ id: 4, name: 'Pro', entryAmount: 25_000000n, feeBps: 300 }),
  Object.freeze({ id: 5, name: 'Elite', entryAmount: 50_000000n, feeBps: 250 }),
  Object.freeze({ id: 6, name: 'Champion', entryAmount: 100_000000n, feeBps: 200 }),
] as const satisfies readonly TierConfig[]);

/**
 * Calculate prize for a tier: pot - fee.
 * @security This mirrors the on-chain fee formula: fee = (2 * entryAmount * feeBps) / 10000.
 * MUST produce identical results to the Vault contract. Parity test required before mainnet.
 */
export function calculatePrize(tier: TierConfig): bigint {
  const pot = tier.entryAmount * 2n;
  const fee = (pot * BigInt(tier.feeBps)) / 10000n;
  return pot - fee;
}
