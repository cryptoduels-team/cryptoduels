/**
 * The dependency bundle the operator transaction helpers and their viem
 * adapter share.
 *
 * It lives here, next to the helpers that consume it, instead of being
 * redeclared per file: four structural copies of the same interface drift
 * silently, because TypeScript sees no mismatch when only one of them grows a
 * field.
 */

import type { PublicClient, WalletClient } from 'viem';
import type { Config } from '../config.js';
import type { NonceQueue } from '../operator/nonce-queue.js';

export interface OperatorDeps {
  publicClient: PublicClient;
  walletClient: WalletClient;
  nonceQueue: NonceQueue;
  cfg: Config;
  /** Operator account. The wallet client MUST have one configured. */
  account: WalletClient['account'] & {};
}
