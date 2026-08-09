/**
 * WS Client Messages Then steps — client-specific assertions.
 *
 * Uses REAL TestableSessionManager for session validation
 * instead of BDD wsAuthAttempted / wsValidationResult flags.
 *
 * Steps:
 *   Then /el jugador esta autenticado$/
 *   Then /la sesion del jugador es valida$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Assert that the player is authenticated by checking if their
 * session exists in TestableSessionManager.
 */
Then(
  /el jugador esta autenticado$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted — ensure @bdd tag is present');
    }

    const address = this.state.player1?.address
      ?? ('0x' + '00'.repeat(20)) as `0x${string}`;

    const session = worker.sessionManager.get(address);
    if (!session) {
      throw new Error(
        `Expected player to be authenticated but no session found in TestableSessionManager`,
      );
    }
  },
);

/**
 * Assert that the session is valid (connection still open).
 * Checks FakeSocket.readyState === OPEN and session exists.
 */
Then(
  /la sesion del jugador es valida$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted — ensure @bdd tag is present');
    }

    const address = this.state.player1?.address
      ?? ('0x' + '00'.repeat(20)) as `0x${string}`;

    const session = worker.sessionManager.get(address);
    if (!session) {
      throw new Error('Expected valid session but no session found in TestableSessionManager');
    }
    if (session.readyState !== 1 /* OPEN */) {
      throw new Error(
        `Expected valid session but connection closed with code ${session.closeCode}`,
      );
    }
  },
);