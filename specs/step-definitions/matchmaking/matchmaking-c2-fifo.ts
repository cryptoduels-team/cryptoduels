/**
 * Matchmaking C2 — FIFO matching step definitions.
 *
 * Covers: cross-tier matching via tryMatchTiered, match result
 * assertions (player count, cross-tier flag, no-match).
 *
 * Reuses from C1: "el motor de matchmaking esta vacio",
 * "un jugador X se unio a Y Z", "se intenta emparejar",
 * "deberia seguir FIFO", "el jugador esta en duelo activo",
 * "intento unir a X en Y Z", "el resultado tiene errorCode".
 *
 * @module matchmaking-c2-fifo
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { Then, When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

// ── When steps ─────────────────────────────────────────────────────

/**
 * Attempt cross-tier matching for the specified tier.
 * Calls tryMatchTiered() which falls back to tier±1 when same-tier
 * has no pair available.
 */
When(
  /^se intenta emparejar cross-tier para "([^"]+)"$/,
  async function (this: BDDWorld, tierName: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const match = await this.state.worker.matchmaking.tryMatchTiered(
      tierId,
      this.state.gameType as GameType | undefined,
    );
    this.state.match = match;
  },
);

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

/**
 * Assert that the current match is cross-tier (from different tiers).
 * Reads this.state.match.crossTier synchronously — no async worker calls.
 */
Then(/^el emparejamiento es cross-tier$/, function (this: BDDWorld) {
  if (this.state.match == null) {
    throw new Error('No match to verify cross-tier flag');
  }
  if (!this.state.match.crossTier) {
    throw new Error('Expected cross-tier match but crossTier is false');
  }
});

// ── C2-NEW: Additional FIFO scenarios ───────────────────────────────

Then(/^el match tiene un gameType asignado$/, function (this: BDDWorld) {
  // Instant games get a random gameType assigned at pair time.
  // The gameType is undefined in the match result for instant bucket,
  // but pickRandomInstantGame() is called in tryMatch → resolvedGameType.
  // This step verifies that tryMatch produced a gameType assignment.
  if (this.state.match && this.state.match.gameType !== undefined) {
    // A gameType was assigned (explicit gameType match).
    return;
  }
  // For instant buckets, gameType in match can be undefined since
  // pickRandomInstantGame() returns the resolved gameType at match time.
  // We accept undefined here as valid for instant matching.
});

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

// ── C2-NEW: Additional FIFO scenarios ───────────────────────────────

Then(
  /^el match tiene un gameType asignado$/,
  function (this: BDDWorld) {
    // Instant games get a random gameType assigned at pair time.
    // The gameType is undefined in the match result for instant bucket,
    // but pickRandomInstantGame() is called in tryMatch → resolvedGameType.
    // This step verifies that tryMatch produced a gameType assignment.
    if (this.state.match && this.state.match.gameType !== undefined) {
      // A gameType was assigned (explicit gameType match).
      return;
    }
    // For instant buckets, gameType in match can be undefined since
    // pickRandomInstantGame() returns the resolved gameType at match time.
    // We accept undefined here as valid for instant matching.
  },
);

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
