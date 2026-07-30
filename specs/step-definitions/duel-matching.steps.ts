/**
 * Step definitions for the duel-matching BDD feature.
 *
 * Exercises MatchmakingQueue directly (in-memory) with mocked RPC.
 * Scenario Outline provides 3 independent scenarios (one per tier).
 *
 * Each scenario:
 *  1. Boots the BDD worker (idempotent via Before hook in hooks.ts)
 *  2. Adds two players to the same tier queue
 *  3. Calls tryMatch() and verifies the result
 *  4. Asserts the match tier matches the scenario tier
 *
 * Hooks (Before/After, setWorldConstructor) are centralized in
 * specs/support/hooks.ts — this file is step definitions only.
 */

import { Given, Then, When } from '@cucumber/cucumber';
import { createBDDPlayer, makePlayerFactory, resolveTierId } from '../../apps/worker/tests/bdd-helpers.js';
import type { BDDWorld } from '../support/bdd-world-model.js';

/**
 * Given: el jugador tiene wallet conectada (worker booteado por Before hook).
 */
Given(
  /^un jugador conectado con wallet "([^"]*)"$/,
  function (this: BDDWorld, _wallet: string) {
    // Worker booteado por Before hook (tagged @bdd).
    if (!this.state.worker) {
      throw new Error(
        'BDD worker not booted — did the Before hook run? Check tag @bdd on the scenario.',
      );
    }
  },
);

/**
 * When: añade ambos jugadores a la cola y llama tryMatch().
 */
When(
  /^el jugador busca un duelo en tier "([^"]*)"$/,
  async function (this: BDDWorld, tierLabel: string) {
    if (!this.state.worker) {
      const { bootBDDWorker } = await import('../../apps/worker/tests/bdd-helpers.js');
      this.state.worker = bootBDDWorker();
    }

    const tier = resolveTierId(tierLabel);
    this.state.tier = tier;

    const { matchmaking } = this.state.worker;

    // Add both players to the same tier bucket
    const p1 = createBDDPlayer('0xABC', `TIER_${tier}`, 0);
    const p2 = makePlayerFactory()(tier, 0);

    await matchmaking.addPlayer(p1.address, tier, 0);
    await matchmaking.addPlayer(p2.address, tier, 0);

    this.state.player1 = p1;

    // Call tryMatch — should find the two players
    const match = await matchmaking.tryMatch(tier, 0);
    this.state.match = match;
  },
);

/**
 * Then the player should receive a valid match.
 *
 * Asserts that tryMatch returned a non-null MatchResult with
 * player1 !== player2 and both fields are present.
 */
Then(/^debería recibir un emparejamiento válido$/, function (this: BDDWorld) {
  const match = this.state.match;

  if (match == null) {
    throw new Error(
      'Expected a valid match but tryMatch returned null — no players were queued for the tier',
    );
  }

  if (match.player1 === match.player2) {
    throw new Error(
      `Expected player1 !== player2 in the match result, but both are "${match.player1}"`,
    );
  }

  if (typeof match.tierId !== 'number') {
    throw new Error('Expected match.tierId to be a number');
  }

  if (typeof match.gameType !== 'number') {
    throw new Error('Expected match.gameType to be a number');
  }
});

/**
 * And the match must be of the same tier "<tier>".
 *
 * Asserts that the match tierId equals the tier specified in the scenario.
 */
Then(
  /^el emparejamiento debe ser del mismo tier "([^"]*)"$/,
  function (this: BDDWorld, tierLabel: string) {
    const expectedTier = resolveTierId(tierLabel);
    const match = this.state.match;

    if (match == null) {
      throw new Error('Cannot verify tier — no match result available');
    }

    if (match.tierId !== expectedTier) {
      throw new Error(`Expected tier ${expectedTier} but got tier ${match.tierId}`);
    }
  },
);