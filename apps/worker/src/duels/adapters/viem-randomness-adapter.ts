/**
 * Viem randomness adapter — VRF fee estimation and fulfillment.
 *
 * The only place in the duels module that imports viem for randomness
 * operations. Delegates to the existing pure function `estimateVrfFee`
 * and implements `fulfillPending` / `waitForReceipt` using viem directly.
 */

import { getAddress, parseAbi } from 'viem';
import type { OperatorDeps } from '../operator-deps.js';
import type { RandomnessPort } from '../ports/randomness-port.js';
import type { TxReceipt } from '../ports/vault-port.js';
import { estimateVrfFee } from '../vrf-fee-estimator.js';
import { warnOnRandomnessFailed, warnOnStuckRefunds } from '../vrf-fulfill-observability.js';

/**
 * Dependencies that the randomness adapter needs at construction; the single
 * declaration lives in `../operator-deps.ts`.
 */
export type RandomnessAdapterDeps = OperatorDeps;

/** ABI fragment for fulfillPending on the testnet VRF coordinator. */
const FULFILL_PENDING_ABI = parseAbi(['function fulfillPending() external']);

/**
 * The QA coordinator is unset, so there is nowhere to fulfill.
 *
 * A typed error, not a bare one: the caller chain (creator → saga recovery) and the
 * runbook for `VRF_COORDINATOR_MISMATCH` both need to tell a misconfiguration apart
 * from a transient RPC failure without matching on a message.
 */
export class VrfCoordinatorUnconfiguredError extends Error {
  constructor() {
    super(
      'TESTNET_VRF_ADDRESS is empty: fulfillPending() needs the testnet coordinator. ' +
        'Gate the call on testnetVrfAddress && vrfAutoFulfillQa (creator.ts).',
    );
    this.name = 'VrfCoordinatorUnconfiguredError';
  }
}

/**
 * Viem-backed implementation of `RandomnessPort`.
 *
 * `estimateFee` delegates to the pure `estimateVrfFee` function.
 * `fulfillPending` uses the exact nonce + simulate + write pattern.
 * `waitForReceipt` returns the actual viem TransactionReceipt (cast to TxReceipt
 * for the port interface), enabling observability functions to scan its logs.
 */
export class ViemRandomnessAdapter implements RandomnessPort {
  constructor(private readonly deps: RandomnessAdapterDeps) {}

  async estimateFee(): Promise<bigint> {
    return estimateVrfFee(this.deps.publicClient, this.deps.cfg);
  }

  async fulfillPending(txKey: string): Promise<`0x${string}`> {
    // Bootstrap builds this adapter in every environment with `testnetVrfAddress`
    // empty on mainnet (duels resolve asynchronously on-chain there), so the
    // refusal belongs to the call, not the constructor: a future caller that
    // forgets the QA gate must fail loudly instead of simulating against "".
    //
    // Both the emptiness check and the checksum resolve happen BEFORE the nonce is
    // taken: an invalid value must not consume a nonce or leave the queue out of
    // sequence.
    const coordinator = this.deps.cfg.testnetVrfAddress;
    if (coordinator === '') throw new VrfCoordinatorUnconfiguredError();
    const address = getAddress(coordinator);

    // Simulate inside the queue, with the assigned nonce — same invariant as
    // createDuel: simulate and write must see one nonce, atomically.
    return this.deps.nonceQueue.enqueue(txKey, async (nonce: number) => {
      const { request } = await this.deps.publicClient.simulateContract({
        address,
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

    return receipt;
  }
}
