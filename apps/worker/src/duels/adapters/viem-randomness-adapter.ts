/**
 * Viem randomness adapter — VRF fee estimation and fulfillment.
 *
 * The only place in the duels module that imports viem for randomness
 * operations. Delegates to the existing pure function `estimateVrfFee`
 * and implements `fulfillPending` / `waitForReceipt` using viem directly.
 */

import type { PublicClient, WalletClient } from 'viem';
import { parseAbi } from 'viem';
import type { Config } from '../../config.js';
import type { RandomnessPort } from '../ports/randomness-port.js';
import type { TxReceipt } from '../ports/vault-port.js';
import { estimateVrfFee } from '../vrf-fee-estimator.js';
import { warnOnRandomnessFailed, warnOnStuckRefunds } from '../vrf-fulfill-observability.js';

/**
 * Dependencies that the randomness adapter needs at construction.
 */
export interface RandomnessAdapterDeps {
  publicClient: PublicClient;
  walletClient: WalletClient;
  nonceQueue: import('../../operator/nonce-queue.js').NonceQueue;
  cfg: Config;
  /** Operator account — the wallet client MUST have one configured. */
  account: WalletClient['account'] & {};
}

/** ABI fragment for fulfillPending on the testnet VRF coordinator. */
const FULFILL_PENDING_ABI = parseAbi(['function fulfillPending() external']);

/**
 * Viem-backed implementation of `RandomnessPort`.
 *
 * `estimateFee` delegates to the pure `estimateVrfFee` function.
 * `fulfillPending` uses the exact nonce + simulate + write pattern.
 * `waitForReceipt` returns the actual viem TransactionReceipt (cast to TxReceipt
 * for the port interface), enabling observability functions to scan its logs.
 */
export class ViemRandomnessAdapter implements RandomnessPort {
  private readonly deps: RandomnessAdapterDeps;

  constructor(deps: RandomnessAdapterDeps) {
    this.deps = deps;
  }

  async estimateFee(): Promise<bigint> {
    return estimateVrfFee(this.deps.publicClient, this.deps.cfg);
  }

  async fulfillPending(txKey: string): Promise<`0x${string}`> {
    // Simulate inside the queue, with the assigned nonce — same invariant as
    // createDuel: simulate and write must see one nonce, atomically.
    return this.deps.nonceQueue.enqueue(txKey, async (nonce: number) => {
      const { request } = await this.deps.publicClient.simulateContract({
        address: this.deps.cfg.testnetVrfAddress as `0x${string}`,
        abi: FULFILL_PENDING_ABI,
        functionName: 'fulfillPending',
        account: this.deps.account,
        nonce,
      });

      return this.deps.walletClient.writeContract(request);
    });
  }

  async waitForReceipt(hash: `0x${string}`, timeoutMs: number): Promise<TxReceipt> {
    const receipt = await this.deps.publicClient.waitForTransactionReceipt({
      hash,
      timeout: timeoutMs,
    });

    // Receipt-level observability belongs to whoever holds the receipt. Keeping it
    // here is what lets the port stay viem-free: the creator never touches logs.
    if (receipt.status === 'success') {
      warnOnStuckRefunds(hash, receipt);
      warnOnRandomnessFailed(hash, receipt);
    }

    return receipt as unknown as TxReceipt;
  }
}
