/**
 * Matchmaking C2 — FIFO matching step definitions.
 *
 * Covers: same-tier matching via tryMatch, match result
 * assertions (player count, no-match, queue membership).
 *
 * Reuses from C1: "el motor de matchmaking esta vacio",
 * "un jugador X se unio a Y Z", "se intenta emparejar",
 * "deberia seguir FIFO", "el jugador esta en duelo activo",
 * "intento unir a X en Y Z", "el resultado tiene errorCode".
 *
 * @module matchmaking-c2-fifo
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import { Then, When } from '@cucumber/cucumber';
import { labelToAddress } from '../../../apps/worker/tests/label-address.js';
import type { BDDWorld } from '../../support/bdd-world-model.js';

// ── When steps ─────────────────────────────────────────────────────

/**
 * Attempt same-tier matching for the specified tier.
 * Calls tryMatch() which only matches within the same tier+gameType.
 */
When(/^se intenta emparejar para "([^"]+)"$/, async function (this: BDDWorld, tierName: string) {
  if (!this.state.worker) {
    throw new Error('BDD worker not booted');
  }
  const tierId = parseInt(tierName.replace('TIER_', ''), 10);
  const match = await this.state.worker.matchmaking.tryMatch(
    tierId,
    this.state.gameType as GameType | undefined,
  );
  this.state.match = match;
});

// ── Then steps ─────────────────────────────────────────────────────

/**
 * Assert that a match result has N players (verifies player1 + player2).
 * Reads this.state.match synchronously — no async worker calls.
 */
Then(/^el emparejamiento tiene (\d+) jugadores$/, function (this: BDDWorld, expectedCount: string) {
  const count = parseInt(expectedCount, 10);
  const match = this.state.match;
  if (count === 2) {
    if (match == null) {
      throw new Error('Expected a match with 2 players but got null');
    }
    if (!match.player1 || !match.player2) {
      throw new Error('Expected player1 and player2 in match result');
    }
    return;
  }
  if (match == null) {
    throw new Error(`Expected ${count} players but got no match`);
  }
});

/**
 * Assert that matching did not produce a result (null match).
 * Usually because different gameTypes or no pair in the bucket.
 * Reads this.state.match synchronously — no async worker calls.
 */
Then(/^el emparejamiento no se produce$/, function (this: BDDWorld) {
  if (this.state.match != null) {
    throw new Error(
      `Expected no match but got players ${this.state.match.player1} and ${this.state.match.player2}`,
    );
  }
});

// ── C2-NEW: Additional FIFO scenarios ───────────────────────────────

Then(
  /^se intenta emparejar de nuevo "([^"]+)" instant$/,
  async function (this: BDDWorld, tierName: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const match = await this.state.worker.matchmaking.tryMatch(tierId, undefined);
    this.state.match = match;
  },
);

/**
 * Assert that a player is still in the matchmaking queue.
 * Calls isInQueue synchronously via the worker's queue.
 */
Then(/^el jugador "([^"]+)" sigue en la cola$/, async function (this: BDDWorld, addr: string) {
  if (!this.state.worker) {
    throw new Error('BDD worker not booted');
  }
  const address = labelToAddress(addr) as `0x${string}`;
  const inQueue = await this.state.worker.matchmaking.isInQueue(address);
  if (!inQueue) {
    throw new Error(`Expected player ${addr} to still be in the queue`);
  }
});
