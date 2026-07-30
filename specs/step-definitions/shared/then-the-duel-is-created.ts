/**
 * Shared Then steps — duel creation assertions.
 *
 * Covers: verifying that a duel was created successfully
 * by checking saga state and WS message output.
 *
 * Steps:
 *   Then /debe crearse el duelo$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Then the duel should have been created.
 *
 * Asserts that the saga was started and no failure was recorded.
 */
Then(
  /debe crearse el duelo$/,
  function (this: BDDWorld) {
    const saga = this.state.saga;
    const messages = this.state.wsMessages;

    if (!saga?.started) {
      throw new Error('Duel creation saga was not started — did "se crea el duelo" run?');
    }

    if (saga.compensated === true) {
      throw new Error('Duel creation was compensated (rolled back)');
    }

    const failureMsg = messages.find(
      (m) => m.type === 'saga:duel_failed',
    );

    if (failureMsg) {
      throw new Error(
        `Duel creation failed: ${JSON.stringify(failureMsg.payload)}`,
      );
    }

    const successMsg = messages.find(
      (m) => m.type === 'saga:duel_created',
    );

    if (!successMsg) {
      throw new Error(
        'Expected a "saga:duel_created" WS message but none was found',
      );
    }
  },
);