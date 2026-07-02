/**
 * Fee calculation — multiply before divide to avoid precision loss.
 *
 * Rule: (entry * bps) / 10000, NEVER entry * (bps / 10000).
 * BigInt truncates on division, so dividing first loses fractional USDC.
 *
 * @see money-decimal-handling SKILL.md §md-07
 */

export interface FeeBreakdown {
  /** Total entry amount from both players */
  totalPool: bigint;
  /** Fee in basis points (e.g. 500 = 5%) */
  bps: number;
  /** Operator fee (RON) */
  operatorFee: bigint;
  /** Treasury fee */
  treasuryFee: bigint;
  /** Total fee deducted */
  totalFee: bigint;
  /** Prize pool (totalPool - totalFee) */
  prizePool: bigint;
}

/**
 * Calculate fees using multiply-before-divide pattern.
 *
 * @param entryAmount - Single player's entry (the contract doubles it)
 * @param feeBps - Fee in basis points (e.g. 500 = 5%)
 * @param ronBps - RON portion of fee in bps (e.g. 250 = 2.5%)
 */
export function calculateFees(
  entryAmount: bigint,
  feeBps: number,
  ronBps: number,
): FeeBreakdown {
  const totalPool = entryAmount * 2n;

  // CORRECT: multiply first, then divide
  const totalFee = (totalPool * BigInt(feeBps)) / 10_000n;
  const operatorFee = (totalPool * BigInt(ronBps)) / 10_000n;
  const treasuryFee = totalFee - operatorFee;

  return {
    totalPool,
    bps: feeBps,
    operatorFee,
    treasuryFee,
    totalFee,
    prizePool: totalPool - totalFee,
  };
}


