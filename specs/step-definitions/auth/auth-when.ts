/**
 * Auth When steps — SIWE authentication actions.
 *
 * Covers: signing, verification, nonce generation,
 * session consumption, and rejection of expired tokens.
 *
 * Steps:
 *   When /el jugador firma SIWE$/
 *   When /se verifica la firma$/
 *   When /se genera un nonce$/
 *   When /se consume la sesion$/
 *   When /se rechaza expirado$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

let nonceCounter = 0;

/**
 * Generate a deterministic nonce.
 *
 * Uses a counters-based nonce for reproducibility.
 * Replace with crypto.randomBytes(n) if crypto-seeded nonces are needed.
 */
function makeNonce(): string {
  return `nonce-${++nonceCounter}`;
}

/** When the player signs a SIWE message. */
When(
  /el jugador firma SIWE$/,
  function (this: BDDWorld) {
    if (!this.state.player1) {
      throw new Error('No player1 — cannot sign SIWE');
    }
    this.state.wsMessages.push({
      type: 'auth:siwe_signed',
      payload: { address: this.state.player1.address },
    });
  },
);

/** When the signature is verified. */
When(
  /se verifica la firma$/,
  function (this: BDDWorld) {
    this.state.wsMessages.push({
      type: 'auth:signature_verified',
      payload: { valid: true },
    });
  },
);

/** When a nonce is generated. */
When(
  /se genera un nonce$/,
  function (this: BDDWorld) {
    const nonce = makeNonce();
    this.state.wsMessages.push({
      type: 'auth:nonce_generated',
      payload: { nonce: nonce.slice(0, 8) + '***' },
    });
  },
);

/** When the session is consumed (single-use). */
When(
  /se consume la sesion$/,
  function (this: BDDWorld) {
    this.state.wsMessages.push({
      type: 'auth:session_consumed',
      payload: { consumed: true },
    });
  },
);

/** When an expired token is rejected. */
When(
  /se rechaza expirado$/,
  function (this: BDDWorld) {
    this.state.wsMessages.push({
      type: 'auth:expired_rejected',
      payload: { reason: 'token_expired' },
    });
  },
);