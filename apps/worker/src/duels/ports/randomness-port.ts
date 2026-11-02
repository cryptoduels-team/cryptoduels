/**
 * Randomness port — VRF fee estimation and fulfillment.
 *
 * Adapters own viem here; the port itself is pure.
 * `TxReceipt` is re-exported from the vault port so both ports
 * share the same contract for transaction receipt semantics.
 */

import type { TxReceipt } from './vault-port.js';

export type { TxReceipt } from './vault-port.js';

export interface RandomnessPort {
  /** Estimate the VRF fee the vault will charge for this request. */
  estimateFee(): Promise<bigint>;

  /**
   * Fulfill a pending VRF request for a previously submitted duel.
   * `txKey` is the nonce-key used by the original `createDuel` call.
   */
  fulfillPending(txKey: string): Promise<`0x${string}`>;

  /**
   * Wait for a transaction receipt.
   * The returned TxReceipt is compatible with both the port interface and
   * viem's TransactionReceipt at runtime (the adapter passes through the
   * full viem object, enabling observability functions to scan its logs).
   */
  waitForReceipt(hash: `0x${string}`, timeoutMs: number): Promise<TxReceipt>;
}
