/**
 * Shared Then steps — WebSocket message assertions.
 *
 * Covers: verifying that specific WS messages were emitted
 * during the scenario execution.
 *
 * Steps:
 *   Then /debe enviarse mensaje "([^"]*)" al jugador$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Then a specific WebSocket message type must have been sent.
 *
 * Scans state.wsMessages for a message whose type matches the
 * expected pattern.
 */
Then(
  /debe enviarse mensaje "([^"]*)" al jugador$/,
  function (this: BDDWorld, expectedType: string) {
    const messages = this.state.wsMessages;

    const found = messages.find(
      (msg) => msg.type === expectedType || msg.type.startsWith(expectedType),
    );

    if (!found) {
      const availableTypes = messages.map((m) => m.type).join(', ') || '(none)';
      throw new Error(
        `Expected WS message type "${expectedType}" not found. ` +
          `Available messages: ${availableTypes}`,
      );
    }
  },
);