/**
 * VRF fulfill submit estimation — gas limit and EIP-1559 fees for
 * `fulfillRandomSeed`. Extracted from oracle-service.ts (line-count split);
 * the submit itself stays in the service.
 *
 * Both estimates are fail-soft: an RPC failure falls back to safe values so
 * the fulfill is still submitted (ADR-0033 settle ladder bounds the cost of
 * a wrong fee).
 *
 * @module vrf/oracle-submit
 */

import type { Address, PublicClient } from 'viem';
import { encodeFunctionData, parseGwei } from 'viem';
import { logger } from '../logger.js';
import { FULFILL_RANDOM_SEED_ABI } from '../operator/abi/vrf-coordinator.js';
import { proofToContractArgs } from './proof-args.js';
import type { Proof } from './prover.js';

/** Gas multiplier for fulfillment — estimateGas buffer. */
const GAS_MULTIPLIER = 1.2;

export interface FulfillCostEstimate {
  gasLimit: bigint;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
}

export async function estimateFulfillSubmitCost(params: {
  publicClient: PublicClient;
  accountAddress?: Address;
  coordinatorAddress: Address;
  proof: Proof;
  reqHash: `0x${string}`;
}): Promise<FulfillCostEstimate> {
  const { publicClient, accountAddress, coordinatorAddress, proof, reqHash } = params;

  // Estimate gas for fulfillRandomSeed via viem (ABI-encoded).
  // Fallback when estimateGas fails: forge measured ~2.7M gas for a real
  // fulfill (ECVRF verification dominates); 500k would revert on-chain.
  let gasLimit: bigint = 3_500_000n;
  let encodedData: `0x${string}` | undefined;
  try {
    encodedData = encodeFunctionData({
      abi: [FULFILL_RANDOM_SEED_ABI],
      functionName: 'fulfillRandomSeed',
      args: [proofToContractArgs(proof), reqHash],
    });
  } catch {
    // Encoding failed; keep fallback gas limit.
  }

  if (encodedData) {
    try {
      gasLimit = (await publicClient.estimateGas({
        account: accountAddress,
        to: coordinatorAddress,
        data: encodedData,
      })) as bigint;
      gasLimit = (gasLimit * BigInt(Math.ceil(GAS_MULTIPLIER * 1000))) / 1000n;
    } catch {
      logger.warn('vrf_estimateGas_failed', {
        reqHash,
        error: (err: unknown) => (err instanceof Error ? err.message : String(err)),
        action: 'vrf_estimateGas_failed',
        hint: 'Using safe fallback gas limit.',
      });
      gasLimit = 3_500_000n;
    }
  }

  // Estimate fees from the RPC.
  let maxFeePerGas: bigint;
  let maxPriorityFeePerGas: bigint;
  try {
    const fees = await publicClient.estimateFeesPerGas();
    maxFeePerGas = fees.maxFeePerGas;
    maxPriorityFeePerGas = fees.maxPriorityFeePerGas;
  } catch {
    logger.warn('vrf_estimateFeesPerGas_failed', {
      reqHash,
      error: (err: unknown) => (err instanceof Error ? err.message : String(err)),
      action: 'vrf_estimateFeesPerGas_failed',
      hint: 'Using chain default fees.',
    });
    maxPriorityFeePerGas = parseGwei('20');
    maxFeePerGas = maxPriorityFeePerGas;
  }

  return { gasLimit, maxFeePerGas, maxPriorityFeePerGas };
}
