/**
 * WS Client Messages Then steps — client-specific assertions.
 *
 * Shared steps (confirmacion, error, campo) are in ws-shared-then.ts.
 * This file contains only client-specific validation assertions.
 *
 * Steps:
 *   Then /el jugador esta autenticado$/
 *   Then /la sesion del jugador es valida$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Assert that the player is authenticated (wsValidationResult.valid = true).
 */
Then(
  /el jugador esta autenticado$/,
  function (this: BDDWorld) {
    const validation = this.state.wsValidationResult;
    if (!validation) {
      throw new Error('No validation result found — check that a When step ran first');
    }
    if (!validation.valid) {
      throw new Error(
        `Expected player to be authenticated but validation failed: ${validation.error}`,
      );
    }
  },
);

/**
 * Assert that the session is valid (no close code, no error).
 */
Then(
  /la sesion del jugador es valida$/,
  function (this: BDDWorld) {
    if (this.state.wsCloseCode !== null) {
      throw new Error(
        `Expected valid session but connection was closed with code ${this.state.wsCloseCode}`,
      );
    }
    if (this.state.wsValidationError) {
      throw new Error(
        `Expected valid session but found error: ${this.state.wsValidationError}`,
      );
    }
  },
);
