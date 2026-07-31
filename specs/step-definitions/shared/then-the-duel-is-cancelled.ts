/**
 * Shared Then steps — duel cancellation assertions.
 *
 * Covers: verifying that a duel was cancelled successfully
 * by checking saga state and WS message output.
 *
 * Steps:
 *   Then /debe cancelarse el duelo$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Then the duel should have been cancelled.
 *
 * In the BDD context this asserts that cancelDuel was called
 * and the saga state reflects a non-compensated but cancelled outcome.
 */
Then(
  /debe cancelarse el duelo$/,
  function (this: BDDWorld) {
    const saga = this.state.saga;
    const messages = this.state.wsMessages;

    if (!saga?.started) {
      throw new Error(
        'Cannot verify cancellation — saga was not started; ' +
          'run "When se crea el duelo" first',
      );
    }

    // The saga must not have been compensated (compensate ≠ cancel).
    if (saga.compensated === true) {
      throw new Error('Duel was compensated, not cancelled');
    }

    // Check for a cancellation WS message.
    const cancelMsg = messages.find(
      (m) => m.type === 'saga:duel_cancelled' || m.type.includes('cancel'),
    );

    if (!cancelMsg) {
      const availableTypes = messages.map((m) => m.type).join(', ') || '(none)';
      throw new Error(
        `Expected a cancellation WS message but none found. ` +
          `Available messages: ${availableTypes}`,
      );
    }
  },
);