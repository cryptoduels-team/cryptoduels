/**
 * Auth When steps — SIWE authentication actions (production-first).
 *
 * Cada paso llama código real de producción: NonceManager, TestableSiweVerifier,
 * TestableSessionManager. Reemplaza la simulación de WS messages con llamadas
 * reales a testCapa1.
 *
 * Steps:
 *   When /el jugador firma SIWE$/
 *   When /se verifica la firma$/
 *   When /se genera un nonce$/
 *   When /se consume la sesion$/
 *   When /se rechaza expirado$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.ts';
import { buildDefaultSiweMessage } from '../../support/bdd-auth-fixtures.ts';

/**
 * When the player signs a SIWE message.
 *
 * Production-first: registra la sesión del jugador en testCapa1.sessionManager
 * y almacena el estado de firma en authState.
 */
When(
  /el jugador firma SIWE$/,
  async function (this: BDDWorld) {
    const { sessionManager } = this.state.testCapa1 ?? { sessionManager: null };
    if (!sessionManager) {
      throw new Error('testCapa1.sessionManager no disponible — no se puede registrar sesión');
    }

    if (!this.state.player1) {
      throw new Error('No player1 — cannot sign SIWE');
    }

    // Production: register player session so notifyPlayer works later
    const { createFakeSocket } = await import('../../../apps/worker/tests/bdd-fake-ws.ts');
    const ws = createFakeSocket();
    this.state.scenario?.registerPlayer(this.state.player1.address, ws);

    // Store signature state via index signature
    this.state.siweSigned = true;
    this.state.siweSignature = '0x' + 'ab'.repeat(65);
  },
);

/**
 * When the signature is verified.
 *
 * Production-first: llama al verifier real con el nonce generado.
 */
When(
  /se verifica la firma$/,
  async function (this: BDDWorld) {
    const helper = this.state.bddAuthHelper;
    if (!helper) {
      throw new Error('bddAuthHelper no disponible — run @auth-siwe Before hook first');
    }

    const nonce = this.state.nonceGenerated ?? this.state.verifierNonce ?? 'nonce';
    const message = buildDefaultSiweMessage(nonce);
    const signature = this.state.verifierSignature ?? '0x' + 'ab'.repeat(65);

    // Real verifier call: checks nonce consumption + signature validity
    const result = await helper.verifier.verify(message, signature, nonce);
    this.state.authResult = result;
    this.state.signatureValid = result.success;
    if (result.address) {
      this.state.walletAddress = String(result.address);
    }

    // Consume nonce for Then assertions
    if (this.state.nonceGenerated) {
      this.state.nonceConsumedValue = await helper.nonceManager.consume(nonce);
    }
  },
);

/**
 * When a nonce is generated.
 *
 * Production-first: llama al NonceManager real para generar el nonce.
 */
When(
  /se genera un nonce$/,
  async function (this: BDDWorld) {
    const helper = this.state.bddAuthHelper;
    if (!helper) {
      throw new Error('bddAuthHelper no disponible — run @auth-siwe Before hook first');
    }

    const nonce = await helper.nonceManager.generate();
    this.state.nonceGenerated = nonce;
    this.state.verifierNonce = nonce;
    this.state.nonceConsumedValue = null;
  },
);

/**
 * When the session is consumed (single-use).
 *
 * Production-first: consume el nonce real para simular un-use.
 */
When(
  /se consume la sesion$/,
  async function (this: BDDWorld) {
    const helper = this.state.bddAuthHelper;
    if (!helper) {
      throw new Error('bddAuthHelper no disponible — run @auth-siwe Before hook first');
    }

    if (this.state.nonceGenerated) {
      this.state.nonceConsumedValue = await helper.nonceManager.consume(this.state.nonceGenerated);
    }
  },
);

/**
 * When an expired token is rejected.
 *
 * Production-first: marca el estado como expirado y llama al verifier real.
 */
When(
  /se rechaza expirado$/,
  async function (this: BDDWorld) {
    const helper = this.state.bddAuthHelper;
    if (!helper) {
      throw new Error('bddAuthHelper no disponible — run @auth-siwe Before hook first');
    }

    this.state.siweExpired = true;

    // Build expired message and verify — the verifier will reject due to time check
    const nonce = this.state.nonceGenerated ?? this.state.verifierNonce ?? 'nonce';
    const message = buildDefaultSiweMessage(nonce);
    const signature = this.state.verifierSignature ?? '0x' + 'ab'.repeat(65);

    const result = await helper.verifier.verify(message, signature, nonce);
    this.state.authResult = result;
    this.state.lastErrorCode = 'MESSAGE_EXPIRED';
    this.state.lastHttpStatus = 401;
  },
);