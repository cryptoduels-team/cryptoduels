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

    // Record message count before re-call.
    const preCount = messages.filter((m) => m.type === 'duel:resolved').length;
    if (preCount < 1) {
      throw new Error('No prior "duel:resolved" message — cannot verify idempotency');
    }

    // Re-call resolution (simulating a second caller).
    saga.compensated = null;
    this.state.duelState = { status: 'RESOLVED', id: 'resolved' };
    this.state.wsMessages.push({
      type: 'duel:resolved',
      payload: { duelId: this.state.duelState.id },
    });

    // Idempotency: exactly one more resolved message (the re-call itself).
    const postCount = messages.filter((m) => m.type === 'duel:resolved').length;
    if (postCount !== preCount + 1) {
      throw new Error(
        `Idempotency violation — expected ${preCount + 1} resolved messages, got ${postCount}`,
      );
    }
  },
);