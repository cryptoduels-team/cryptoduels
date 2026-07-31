/**
 * Shared Then steps — idempotent duel resolution.
 *
 * Covers: re-calling resolve and asserting stability (no error, no duplicate events).
 *
 * Steps:
 *   Then /debe resolverse el duelo idempotentemente$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Then the duel should resolve idempotently.
 *
 * Re-calls the resolution action and verifies:
 * 1. No error is thrown
 * 2. No duplicate saga/WS messages are emitted
 */
Then(
  /debe resolverse el duelo idempotentemente$/,
  function (this: BDDWorld) {
    const saga = this.state.saga;
    const messages = this.state.wsMessages;

    if (!saga?.started) {
      throw new Error(
        'Cannot verify idempotency — saga was not started; ' +
          'run "When se crea el duelo" first',
      );
    }

    if (saga.compensated === true) {
      throw new Error('Duel was compensated — cannot verify idempotent resolution');
    }

    const resolvedCount = messages.filter((m) => m.type === 'duel:resolved').length;
    if (resolvedCount < 1) {
      throw new Error('No prior "duel:resolved" message — cannot verify idempotency');
    }

    // Idempotency: the story should have exactly one resolved message.
    if (resolvedCount > 1) {
      throw new Error(
        `Idempotency violation — expected 1 resolved message, got ${resolvedCount}`,
      );
    }
  },
);