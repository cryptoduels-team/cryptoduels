/**
 * Seed courier — bridges VRF seeds from mainnet coordinator to Saigon vault.
 *
 * Observes VRF fulfillment events on mainnet (Ronin 2020), deduplicates by
 * (txHash, logIndex), and calls `fulfillExternalSeed(duelId, seed)` on the
 * Saigon vault via the operator wallet + nonce queue.
 *
 * Toggle: SEED_COURIER_ENABLED env var. Disabled by default.
 *
 * TODO P9/P10: This is a STUB for TDD RED phase.
 * All functions throw NotImplementedError until the feature is implemented.
 */

import type { PublicClient, WalletClient } from 'viem';
import type { Config } from '../config.js';
import type { NonceQueue } from '../operator/nonce-queue.js';

export interface SeedCourierDeps {
  mainnetClient: PublicClient;
  walletClient: WalletClient;
  nonceQueue: NonceQueue;
  cfg: Config;
  /** Redis or in-memory store for tracking used seeds and pending duels. */
  store: SeedCourierStore;
}

export interface SeedCourierStore {
  /** Check if a (txHash, logIndex) has already been processed. */
  isEventProcessed(txHash: string, logIndex: number): Promise<boolean>;
  /** Mark an event as processed. */
  markEventProcessed(txHash: string, logIndex: number): Promise<void>;
  /** Check if a seed has already been used for any duel. */
  isSeedUsed(seed: bigint): Promise<boolean>;
  /** Mark a seed as used for a specific duel. */
  markSeedUsed(seed: bigint, duelId: bigint): Promise<void>;
  /** Get pending duels that need resolution. */
  getPendingDuels(): Promise<readonly { duelId: bigint; vrfRequestHash: `0x${string}` }[]>;
}

/**
 * Start the seed courier — watches mainnet VRF events and delivers seeds
 * to pending Saigon duels.
 *
 * @returns An object with a `stop()` method to halt the courier.
 */
export async function startSeedCourier(
  _deps: SeedCourierDeps,
): Promise<{ stop: () => void }> {
  throw new NotImplementedError('startSeedCourier');
}

/**
 * Process a single VRF fulfillment event from mainnet.
 * Deduplicates, checks seed uniqueness, and delivers to pending duel.
 */
export async function processMainnetVrfEvent(
  _deps: SeedCourierDeps,
  _event: {
    txHash: string;
    logIndex: number;
    seed: bigint;
  },
): Promise<void> {
  throw new NotImplementedError('processMainnetVrfEvent');
}

/**
 * Deliver a seed to a specific pending duel on Saigon vault.
 */
export async function deliverSeedToDuel(
  _deps: SeedCourierDeps,
  _duelId: bigint,
  _seed: bigint,
): Promise<`0x${string}`> {
  throw new NotImplementedError('deliverSeedToDuel');
}

/**
 * Check if the seed courier is enabled via environment variable.
 */
export function isSeedCourierEnabled(): boolean {
  return process.env.SEED_COURIER_ENABLED === 'true';
}

class NotImplementedError extends Error {
  constructor(fn: string) {
    super(`STUB: ${fn} not yet implemented — external-seed-fallback RED phase`);
    this.name = 'NotImplementedError';
  }
}
