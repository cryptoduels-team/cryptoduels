/**
 * Shared helpers for duel-lifecycle step definitions.
 */

import type { BDDWorld } from '../../support/bdd-world-model.js';
import { DuelLifecycleStatus } from '../../support/bdd-world-model.js';

/** Normalize a player label to an address. */
export function addr(world: BDDWorld, label: string): string {
  if (label.startsWith('0x')) return label;
  // Player labels like "player-42"  padded address
  return `0x${label.replace(/[^a-zA-Z0-9]/g, '').padEnd(40, '0')}`;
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
  if (value === DuelLifecycleStatus.WAITING || value === DuelLifecycleStatus.MATCHED || value === DuelLifecycleStatus.ACTIVE || value === DuelLifecycleStatus.RESOLVED || value === DuelLifecycleStatus.CANCELLED) {
    return value;
  }
  throw new Error(`Invalid duel lifecycle status "${value}"`);
}
