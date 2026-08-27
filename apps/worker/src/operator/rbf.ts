/**
 * Replace-By-Fee (RBF) gas bumping for operator transactions.
 *
 * Pure BigInt math — zero floating point. Factor 1100/1000 to avoid float
 * precision issues (ponytail: simple > clever).
 *
 * RBF minimum bump per EIP-1559: 10% on maxPriorityFeePerGas.
 * Hard caps: maxPriorityFeePerGas <= 100 gwei, maxFeePerGas <= 200 gwei.
 */

import { parseGwei } from 'viem';

const RBF_BUMP_FACTOR_NUMERATOR = 1100n; // 1.1× (10% bump)
const RBF_BUMP_FACTOR_DENOMINATOR = 1000n;

const MAX_PRIORITY_FEE_CAP = parseGwei('100'); // 100 gwei hard cap
const MAX_FEE_CAP = parseGwei('200'); // 200 gwei hard cap

export interface GasParams {
  readonly maxPriorityFeePerGas: bigint;
  readonly maxFeePerGas: bigint;
}

/**
 * Bump gas fees by the RBF factor (default 10%).
 * Uses integer arithmetic only — no floats.
 * Caps enforced: maxPriorityFee <= 100 gwei, maxFee <= 200 gwei.
 */
export function bumpGas(
  oldParams: GasParams,
  factor = RBF_BUMP_FACTOR_NUMERATOR,
): GasParams {
  const bumpedPriority = (oldParams.maxPriorityFeePerGas * factor) / RBF_BUMP_FACTOR_DENOMINATOR;
  const bumpedFee = (oldParams.maxFeePerGas * factor) / RBF_BUMP_FACTOR_DENOMINATOR;
  return enforceGasCaps({
    maxPriorityFeePerGas: bumpedPriority,
    maxFeePerGas: bumpedFee,
  });
}

/**
 * Enforce hard gas caps on fee params.
 * Caps: maxPriorityFee <= 100 gwei, maxFee <= 200 gwei.
 * Also clamps values already above cap (post-RBF sanity).
 */
export function enforceGasCaps(params: GasParams): GasParams {
  return {
    maxPriorityFeePerGas: params.maxPriorityFeePerGas > MAX_PRIORITY_FEE_CAP
      ? MAX_PRIORITY_FEE_CAP
      : params.maxPriorityFeePerGas,
    maxFeePerGas: params.maxFeePerGas > MAX_FEE_CAP
      ? MAX_FEE_CAP
      : params.maxFeePerGas,
  };
}