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

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../support/bdd-world-model.js';

/**
 * Then the player should receive a valid match.
 *
 * Legacy step — kept for backward compatibility with existing feature
 * files that use "deberia recibir un emparejamiento valido".
 * Reusable variant is in shared/then-the-player-is-matched.ts.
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
