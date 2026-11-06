import { calculateSplit, MAX_FEE_BPS } from '@cryptoduels/shared/constants/tiers';

/**
 * Prize calculation for duel resolution.
 *
 * The formula and the fee cap live in `packages/shared/constants/tiers.ts` so
 * the web app, the worker and the contract parity test all read the same
 * numbers. This module used to carry its own copy of both; two copies of a
 * money formula is how the tier table drifted from SPEC.md for months.
 *
 * @security MUST produce identical results to the Vault contract.
 *   `fee-cap-parity.test.ts` pins the cap against the Solidity source.
 */

export { MAX_FEE_BPS };

export function calculateDuelPrize(
  entryAmount: bigint,
  feeBps: bigint,
): { pot: bigint; fee: bigint; prize: bigint } {
  if (entryAmount < 0n) throw new RangeError('entryAmount must be non-negative');
  if (feeBps < 0n || feeBps > MAX_FEE_BPS) {
    throw new RangeError(`feeBps must be 0-${MAX_FEE_BPS} (matches Vault.MAX_FEE_BPS)`);
  }
  return calculateSplit(entryAmount, feeBps);
}
