/**
 * Shared Then steps — player matching assertions.
 *
 * Covers: verifying match result, tier correctness, and player uniqueness.
 *
 * Steps:
 *   Then /deberia recibir un emparejamiento$/
 *   Then /el emparejamiento debe ser del mismo tier "([^"]*)"$/
 *   Then /los jugadores deben ser diferentes$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { resolveTierId } from '../../../apps/worker/tests/bdd-helpers.js';

/**
 * Then the player should receive a match.
 *
 * Asserts that state.match is non-null and both player fields are present.
 */
Then(
  /deberia recibir un emparejamiento$/,
  function (this: BDDWorld) {
    const match = this.state.match;

    if (match == null) {
      throw new Error(
        'Expected a match but tryMatch returned null — ' +
          'no players were queued for the tier, or tryMatch was not called',
      );
    }

    if (typeof match.tierId !== 'number') {
      throw new Error('Expected match.tierId to be a number');
    }

    if (typeof match.gameType !== 'number') {
      throw new Error('Expected match.gameType to be a number');
    }
  },
);

/**
 * Then the match tier must match the expected tier label.
 *
 * Resolves the tier label string to a numeric ID and compares.
 */
Then(
  /el emparejamiento debe ser del mismo tier "([^"]*)"$/,
  function (this: BDDWorld, tierLabel: string) {
    const expectedTier = resolveTierId(tierLabel);
    const match = this.state.match;

    if (match == null) {
      throw new Error('Cannot verify tier — no match result available');
    }

    if (match.tierId !== expectedTier) {
      throw new Error(
        `Expected tier ${expectedTier} but got tier ${match.tierId}`,
      );
    }
  },
);

/**
 * Then the two matched players must be different addresses.
 */
Then(
  /los jugadores deben ser diferentes$/,
  function (this: BDDWorld) {
    const match = this.state.match;

    if (match == null) {
      throw new Error('Cannot compare players — no match result available');
    }

    if (match.player1 === match.player2) {
      throw new Error(
        `Expected player1 !== player2, but both are "${match.player1}"`,
      );
    }
  },
);