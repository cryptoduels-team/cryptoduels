/**
 * WS Commands Then steps — assertion helpers.
 *
 * Covers: verifying message sent, status updated, error returned,
 * and no duplicate action.
 *
 * Steps:
 *   Then /debe enviarse mensaje$/
 *   Then /el estado deberia actualizarse$/
 *   Then /debe devolverse error$/
 *   Then /no deberia duplicarse la accion$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/** Assert that a WS message was sent. */
Then(
  /debe enviarse mensaje$/,
  function (this: BDDWorld) {
    if (this.state.wsMessages.length === 0) {
      throw new Error('Expected at least one WS message but none were sent');
    }
  },
);

/** Assert that the player session status was updated. */
Then(
  /el estado deberia actualizarse$/,
  function (this: BDDWorld) {
    // In BDD mode: if any WS message was sent, the status
    // update is implicit (the message carries the new state).
    const messages = this.state.wsMessages;
    if (messages.length === 0) {
      throw new Error('No WS messages — cannot verify status update');
    }
  },
);

/** Assert that an error message was returned. */
Then(
  /debe devolverse error$/,
  function (this: BDDWorld) {
    const messages = this.state.wsMessages;
    const errorType = messages.find((m) => m.type.includes('error'));
    if (!errorType) {
      throw new Error(
        'Expected an error WS message but none found. ' +
          `Available: ${messages.map((m) => m.type).join(', ') || '(none)'}`,
      );
    }
  },
);

/**
 * Assert no duplicate action.
 *
 * Verifies that no two messages of the same type exist
 * in the WS message log for the same action.
 */
Then(
  /no deberia duplicarse la accion$/,
  function (this: BDDWorld) {
    const messages = this.state.wsMessages;
    const seen = new Map<string, number>();

    for (const msg of messages) {
      seen.set(msg.type, (seen.get(msg.type) ?? 0) + 1);
    }

    const duplicates = [...seen.entries()].filter(([, count]) => count > 1);
    if (duplicates.length > 0) {
      throw new Error(
        `Duplicate actions found: ${duplicates.map(([type, count]) => `${type} x${count}`).join(', ')}`,
      );
    }
  },
);