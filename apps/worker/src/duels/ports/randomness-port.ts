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
   * `txKey` is the nonce-queue key, not the duel's identity: it only exists so
   * concurrent fulfillments serialize on distinct queue entries.
   */
  fulfillPending(txKey: string): Promise<`0x${string}`>;

  /**
   * Wait for a transaction receipt. Only `status` and `blockNumber` cross the
   * boundary; the adapter inspects the raw receipt (and its logs) itself.
   */
  waitForReceipt(hash: `0x${string}`, timeoutMs: number): Promise<TxReceipt>;
}
