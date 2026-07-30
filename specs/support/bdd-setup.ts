/**
 * Cucumber World for BDD specs.
 *
 * Provides per-scenario state for players, matches, and the BDD worker.
 */

import { World } from '@cucumber/cucumber';
import type { BDDPlayer, bootBDDWorker, MatchResult } from '../../apps/worker/tests/bdd-helpers.js';

/** Shared state for a single BDD scenario. */
interface BDDWorldState {
  player: BDDPlayer | null;
  match: MatchResult | null;
  worker: ReturnType<typeof bootBDDWorker> | null;
  tier: number;
}

/**
 * Cucumber World instance for BDD specs.
 *
 * Each scenario gets a fresh instance with clean state.
 */
export class BDDWorld extends World {
  private _state: BDDWorldState = {
    player: null,
    match: null,
    worker: null,
    tier: 1,
  };

  get state(): BDDWorldState {
    return this._state;
  }

  set state(next: BDDWorldState) {
    this._state = next;
  }
}
