/**
 * WS Server Messages Then steps — server-specific assertions.
 *
 * Checks REAL TestableSessionManager.messagesSent audit log
 * instead of BDD wsMessages arrays.
 *
 * Steps:
 *   Then /el servidor notifica a ambos jugadores$/
 *   Then /el jugador recibe notificacion de estado$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Assert that the server notified both players
 * (sessionManager.messagesSent has 2+ entries).
 */
Then(
  /el servidor notifica a ambos jugadores$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted — ensure @bdd tag is present');
    }

    const records = worker.sessionManager.messagesSent;
    if (records.length < 2) {
      const available = records.map(r => `${r.message.type}@${r.address}`).join(', ') || '(none)';
      throw new Error(
        `Expected server to notify both players but only ${records.length} message(s) sent. Available: ${available}`,
      );
    }
  },
);

/**
 * Assert that the player received a status notification.
 * Checks TestableSessionManager.messagesSent for non-error messages.
 */
Then(
  /el jugador recibe notificacion de estado$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted — ensure @bdd tag is present');
    }

    const records = worker.sessionManager.messagesSent;
    if (records.length === 0) {
      throw new Error('Expected at least one status notification but none were sent');
    }

    // Check that at least one message is a status update (not an error)
    const statusMsg = records.find(
      (r) => !(r.message as { type?: string }).type?.startsWith('error'),
    );
    if (!statusMsg) {
      throw new Error('Expected a status notification but only found error messages');
    }
  },
);