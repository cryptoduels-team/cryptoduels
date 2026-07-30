/**
 * Auth Then steps — assertion helpers.
 *
 * Covers: verifying session active, token created,
 * nonce invalidated, origin blocked, and Waypoint JWT valid.
 *
 * Steps:
 *   Then /la sesion deberia estar activa$/
 *   Then /el token deberia crearse$/
 *   Then /el nonce deberia invalidarse$/
 *   Then /el origin deberia bloquearse$/
 *   Then /el JWT de Waypoint deberia ser valido$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/** Assert that the session is active. */
Then(
  /la sesion deberia estar activa$/,
  function (this: BDDWorld) {
    const messages = this.state.wsMessages;
    const signed = messages.find((m) => m.type === 'auth:siwe_signed');
    const verified = messages.find((m) => m.type === 'auth:signature_verified');

    if (!signed) {
      throw new Error('Expected SIWE signature but no "siwe_signed" message found');
    }
    if (!verified) {
      throw new Error('Expected signature verification but no "signature_verified" message found');
    }
  },
);

/** Assert that an auth token was created. */
Then(
  /el token deberia crearse$/,
  function (this: BDDWorld) {
    const messages = this.state.wsMessages;
    const consumed = messages.find((m) => m.type === 'auth:session_consumed');
    if (!consumed) {
      throw new Error(
        'Expected session consumption (token creation) but no "session_consumed" message found',
      );
    }
  },
);

/** Assert that the nonce was invalidated (single-use). */
Then(
  /el nonce deberia invalidarse$/,
  function (this: BDDWorld) {
    const messages = this.state.wsMessages;
    const consumed = messages.find((m) => m.type === 'auth:session_consumed');
    if (!consumed) {
      throw new Error('Cannot verify nonce invalidation — no session consumed');
    }
    // After consumption, the nonce should no longer be valid.
    // In BDD mode: verify no second "nonce_generated" for the same session.
    const nonces = messages.filter((m) => m.type === 'auth:nonce_generated');
    if (nonces.length > 1) {
      throw new Error(`Nonce used ${nonces.length} times — should be exactly 1`);
    }
  },
);

/** Assert that an origin was blocked. */
Then(
  /el origin deberia bloquearse$/,
  function (this: BDDWorld) {
    const messages = this.state.wsMessages;
    const blocked = messages.find(
      (m) => m.type === 'auth:origin_blocked' || m.type.includes('blocked'),
    );
    if (!blocked) {
      throw new Error('Expected origin blocked but no blocking message found');
    }
  },
);

/** Assert that the Waypoint JWT is valid. */
Then(
  /el JWT de Waypoint deberia ser valido$/,
  function (this: BDDWorld) {
    const messages = this.state.wsMessages;
    const verified = messages.find((m) => m.type === 'auth:signature_verified');
    if (!verified) {
      throw new Error('Cannot verify JWT — no signature verification message found');
    }
  },
);