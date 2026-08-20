/**
 * Shared Then steps — on-chain state change assertions.
 *
 * Covers: verifying that a simulated on-chain event was recorded
 * during the scenario.
 *
 * Steps:
 *   Then /el estado on-chain debe actualizarse a "([^"]*)"$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Then the on-chain state must reflect the expected event type.
 *
 * Scans state.onChainEvents for a matching eventType.
 */
Then(
  /el estado on-chain debe actualizarse a "([^"]*)"$/,
  function (this: BDDWorld, expectedEvent: string) {
    const events = this.state.onChainEvents;

    const found = events.find((e) => e.type === expectedEvent);

    if (!found) {
      const availableTypes = events.map((e) => e.type).join(', ') || '(none)';
      throw new Error(
        `Expected on-chain event "${expectedEvent}" not found. ` +
          `Available events: ${availableTypes}`,
      );
    }
  },
);
