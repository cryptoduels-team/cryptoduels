export interface TierConfig {
  readonly id: number;
  readonly name: string;
  readonly entryAmount: bigint;
  readonly feeBps: number;
}

export const TIERS: readonly TierConfig[] = [
  { id: 1, name: 'Nano',    entryAmount: 1_000000n,   feeBps: 500 },
  { id: 2, name: 'Micro',   entryAmount: 5_000000n,   feeBps: 400 },
  { id: 3, name: 'Standard',entryAmount: 10_000000n,  feeBps: 350 },
  { id: 4, name: 'Pro',     entryAmount: 25_000000n,  feeBps: 300 },
  { id: 5, name: 'Elite',   entryAmount: 50_000000n,  feeBps: 250 },
  { id: 6, name: 'Champion',entryAmount: 100_000000n, feeBps: 200 },
] as const;

/** Calculate prize for a tier: pot - fee */
export function calculatePrize(tier: TierConfig): bigint {
  const pot = tier.entryAmount * 2n;
  const fee = (pot * BigInt(tier.feeBps)) / 10000n;
  return pot - fee;
}
