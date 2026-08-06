/**
 * WS Server Messages Then steps — server-specific assertions.
 *
 * Shared steps (confirmacion, error, campo) are in ws-shared-then.ts.
 * This file contains only server-specific notification assertions.
 *
 * Steps:
 *   Then /el servidor notifica a ambos jugadores$/
 *   Then /el jugador recibe notificacion de estado$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Assert that the server notified both players (wsMessages has 2+ entries).
 */
Then(
  /el servidor notifica a ambos jugadores$/,
  function (this: BDDWorld) {
    const messages = this.state.wsMessages;
    if (messages.length < 2) {
      throw new Error(
        `Expected server to notify both players but only ${messages.length} message(s) sent`,
      );
    }
  },
);

/**
 * Assert that the player received a status notification.
 */
Then(
  /el jugador recibe notificacion de estado$/,
  function (this: BDDWorld) {
    const messages = this.state.wsMessages;
    if (messages.length === 0) {
      throw new Error('Expected at least one status notification but none were sent');
    }
    // Check that at least one message is a status update (not an error)
    const statusMsg = messages.find((msg) => !msg.type.startsWith('error'));
    if (!statusMsg) {
      throw new Error('Expected a status notification but only found error messages');
    }
  },
);
