/**
 * VRF fee estimation — queries the VRF Coordinator on-chain.
 *
 * Gas price formula mirrors the Vault V4 contract:
 *   `gasPriceToFulfill = block.baseFeePerGas + vault.vrfGasPriceOffset()`
 *
 * The offset is admin-tunable storage in the vault (default 30 gwei, bounds
 * `[1, 500]` gwei). We read it at every estimation so a tuning round-trips
 * without redeploying the worker.
 *
 * Cascade: coordinator estimate → vault.vrfFeeFallback → VRF_FEE_FALLBACK_CONST.
 * Triggers vault fallback when coordinator returns 0n (coordinator down / uninitialized)
 * or throws (RPC error). Falls back to the hardcoded const only if the vault read also
 * fails, ensuring the operator can tune the fallback via setVrfFeeFallback without a
 * worker redeploy.
 */

import type { PublicClient } from 'viem';
import { parseAbi, parseEther, parseGwei } from 'viem';
import type { Config } from '../config.js';
import { logger } from '../logger.js';

export const VRF_CALLBACK_GAS_LIMIT = 500_000n;
export const VRF_FEE_BUFFER_BPS = 15_000n; // 150% (1.5x) — generous buffer, refund handles the rest
export const VRF_FEE_FALLBACK_CONST = parseEther('0.5'); // Last-resort const if all cascade steps fail
const L2_BASE_FEE_FALLBACK = 1_000_000_000n; // 1 gwei — Ronin L2 post-OP-Stack default basefee

// Stryker disable next-line ArrayDeclaration : ABI consumed by viem internally; mocked readContract bypasses ABI validation
export const vrfCoordinatorAbi = parseAbi([
  'function estimateRequestRandomFee(uint256 callbackGasLimit, uint256 gasPrice) view returns (uint256)',
]);
// Stryker disable next-line ArrayDeclaration : ABI consumed by viem internally; mocked readContract bypasses ABI validation
const vaultVrfOffsetAbi = parseAbi(['function vrfGasPriceOffset() view returns (uint256)']);
// Stryker disable next-line ArrayDeclaration : ABI consumed by viem internally; mocked readContract bypasses ABI validation
const vaultVrfFeeFallbackAbi = parseAbi(['function vrfFeeFallback() view returns (uint256)']);

/**
 * Cascade step 2: read vault.vrfFeeFallback.
 * Falls back to VRF_FEE_FALLBACK_CONST if the vault read also fails or returns 0n.
 */
async function readVaultFeeFallback(
  publicClient: PublicClient,
  vaultAddress: `0x${string}`,
): Promise<bigint> {
  try {
    const vaultFallback = await publicClient.readContract({
      address: vaultAddress,
      abi: vaultVrfFeeFallbackAbi,
      functionName: 'vrfFeeFallback',
    });

    if (vaultFallback === 0n) {
      logger.warn('vrf:vault_fallback_zero', {
        action: 'vrf_fee',
        cascade: 'const_fallback',
        fallback: VRF_FEE_FALLBACK_CONST.toString(),
      });
      return VRF_FEE_FALLBACK_CONST;
    }

    // Stryker disable next-line CallExpression : logger calls are observability, not behavior
    logger.debug('vrf:vault_fallback_used', {
      action: 'vrf_fee',
      vaultFallback: vaultFallback.toString(),
    });
    return vaultFallback;
  } catch (vaultErr) {
    // Cascade step 2 failed — use hardcoded const
    // Stryker disable next-line CallExpression : logger calls are observability, not behavior
    logger.warn('vrf:vault_fallback_failed', {
      action: 'vrf_fee',
      error: vaultErr instanceof Error ? vaultErr.message : String(vaultErr),
      cascade: 'const_fallback',
      fallback: VRF_FEE_FALLBACK_CONST.toString(),
    });
    return VRF_FEE_FALLBACK_CONST;
  }
}

/**
 * Estimate VRF fee from the coordinator.
 *
 * Cascade: coordinator estimate → vault.vrfFeeFallback → VRF_FEE_FALLBACK_CONST.
 */
export async function estimateVrfFee(
  publicClient: PublicClient,
  cfg: Pick<Config, 'vaultAddress' | 'vrfAddress' | 'vrfEstimatorGasPriceFloorGwei'>,
): Promise<bigint> {
  try {
    const block = await publicClient.getBlock();
    const baseFee = block.baseFeePerGas ?? L2_BASE_FEE_FALLBACK;

    const vrfGasPriceOffset = await publicClient.readContract({
      address: cfg.vaultAddress,
      abi: vaultVrfOffsetAbi,
      functionName: 'vrfGasPriceOffset',
    });
    const computedGasPrice = baseFee + vrfGasPriceOffset;

    // Enforce floor: coordinator rejects gasPrice < 21 gwei (Ronin post-L2 minimum)
    const floorGwei = BigInt(cfg.vrfEstimatorGasPriceFloorGwei ?? 21);
    const floorGasPrice = parseGwei(String(floorGwei));
    // Stryker disable next-line EqualityOperator : equivalent — when computedGasPrice === floorGasPrice both branches return same value
    const gasPrice = computedGasPrice > floorGasPrice ? computedGasPrice : floorGasPrice;

    const estimatedFee = await publicClient.readContract({
      address: cfg.vrfAddress,
      abi: vrfCoordinatorAbi,
      functionName: 'estimateRequestRandomFee',
      args: [VRF_CALLBACK_GAS_LIMIT, gasPrice],
    });

    // Cascade step 1: coordinator returned 0n — read vault.vrfFeeFallback
    if (estimatedFee === 0n) {
      // Stryker disable next-line CallExpression : logger calls are observability, not behavior
      logger.warn('vrf:fee_estimation_zero', {
        action: 'vrf_fee',
        cascade: 'vault_fallback',
        baseFee: baseFee.toString(),
        gasPrice: gasPrice.toString(),
      });
      return await readVaultFeeFallback(publicClient, cfg.vaultAddress);
    }

    // Enforce floor: fee must be >= gasPrice * (callbackGasLimit + 500_000)
    const minFee = gasPrice * (VRF_CALLBACK_GAS_LIMIT + 500_000n);
    // Stryker disable next-line EqualityOperator : equivalent — when estimatedFee === minFee both branches return same value
    const feeAfterFloor = estimatedFee > minFee ? estimatedFee : minFee;

    // Add buffer: fee * 150% / 100%
    const bufferedFee = (feeAfterFloor * VRF_FEE_BUFFER_BPS) / 10_000n;

    // Stryker disable next-line CallExpression : logger calls are observability, not behavior
    logger.debug('vrf:fee_estimated', {
      action: 'vrf_fee',
      estimated: estimatedFee.toString(),
      afterFloor: feeAfterFloor.toString(),
      buffered: bufferedFee.toString(),
      baseFee: baseFee.toString(),
      vrfGasPriceOffset: vrfGasPriceOffset.toString(),
      gasPrice: gasPrice.toString(),
    });

    return bufferedFee;
  } catch (err) {
    // Cascade step 1 (throw path): coordinator threw — read vault.vrfFeeFallback
    // Stryker disable next-line CallExpression : logger calls are observability, not behavior
    logger.warn('vrf:fee_estimation_failed', {
      action: 'vrf_fee',
      error: err instanceof Error ? err.message : String(err),
      cascade: 'vault_fallback',
    });
    return await readVaultFeeFallback(publicClient, cfg.vaultAddress);
  }
}
