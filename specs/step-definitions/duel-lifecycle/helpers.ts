/**
 * Shared helpers for duel-lifecycle step definitions.
 */

import { labelToAddress } from '../../../apps/worker/tests/label-address.js';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { DuelLifecycleStatus } from '../../support/bdd-world-model.js';

/** Default entry fee for lifecycle scenarios. */
export const DEFAULT_ENTRY_FEE = 2_000_000n;

/**
 * Seed vault USDC for both players so mock saga can call vault.deposit().
 * Must be called AFTER players are known and BEFORE duelState.addDuel().
 */
export function seedVaultForDuel(
  world: BDDWorld,
  player1: string,
  player2: string,
  amount: bigint = DEFAULT_ENTRY_FEE,
): void {
  const vault = world.state.worker?.vault;
  if (!vault) return; // no vault available, skip seeding
  if (vault.getUsdcBalance(player1 as `0x${string}`) < amount) {
    vault.seedUsdcBalance(player1 as `0x${string}`, amount * 2n);
    vault.seedVaultBalance(player1 as `0x${string}`, amount * 2n);
  }
  if (player2?.startsWith('0x') && vault.getUsdcBalance(player2 as `0x${string}`) < amount) {
    vault.seedUsdcBalance(player2 as `0x${string}`, amount * 2n);
    vault.seedVaultBalance(player2 as `0x${string}`, amount * 2n);
  }
}

/** Normalize a player label to an address. */
export function addr(_world: BDDWorld, label: string): string {
  // Same rule as everywhere else: labels are converted, not zero-padded. The
  // old body padded `player-42` into `0xplayer42…`, which is 42 characters and
  // not hex, so `normalizeAddress` rejects it the moment it reaches production.
  return labelToAddress(label);
}

/** Get or create a player in the BDD world. */
export function getOrCreate(world: BDDWorld, label: string): string {
  const a = addr(world, label);
  if (!world.state.redisKeys.has(a)) {
    world.state.redisKeys.set(a, 'player');
  }
  return a;
}

/** Validate a Gherkin-captured status string against the lifecycle enum. */
export function toDuelLifecycleStatus(value: string): DuelLifecycleStatus {
  if (
    value === DuelLifecycleStatus.WAITING ||
    value === DuelLifecycleStatus.MATCHED ||
    value === DuelLifecycleStatus.ACTIVE ||
    value === DuelLifecycleStatus.RESOLVED ||
    value === DuelLifecycleStatus.CANCELLED
  ) {
    return value;
  }
  throw new Error(`Invalid duel lifecycle status "${value}"`);
}
