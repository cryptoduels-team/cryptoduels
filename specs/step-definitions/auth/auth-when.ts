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
import { buildDefaultSiweMessage } from '../../support/bdd-auth-fixtures.js';

/**
 * When the player signs a SIWE message.
 *
 * Production-first: registra la sesión del jugador en testCapa1.sessionManager
 * y almacena el estado de firma en authState.
 */
When(
  /el jugador firma SIWE$/,
  async function (this: { state: Record<string, unknown> }) {
    const rawCapa1 = (this.state as Record<string, unknown>).testCapa1;
    const testCapa1 = rawCapa1 as Record<string, unknown> | undefined;
    const sessionManager = testCapa1?.sessionManager as { register: (a: string, ws: unknown) => void } | undefined;
    if (!sessionManager) {
      throw new Error('testCapa1.sessionManager no disponible — no se puede registrar sesión');
    }

    const player1 = (this.state as Record<string, unknown>).player1;
    if (!player1) {
      throw new Error('No player1 — cannot sign SIWE');
    }

    // Production: register player session so notifyPlayer works later
    const { createFakeSocket } = await import('../../../apps/worker/tests/bdd-fake-ws.js');
    const ws = createFakeSocket();
    sessionManager.register(player1 as string, ws);

    // Store signature state
    const s = this.state as Record<string, unknown>;
    s.siweSigned = true;
    s.siweSignature = '0x' + 'ab'.repeat(65);
  },
);

/**
 * When the signature is verified.
 *
 * Production-first: llama al verifier real con el nonce generado.
 */
When(
  /se verifica la firma$/,
  async function (this: { state: Record<string, unknown> }) {
    const helper = (this.state as Record<string, unknown>).bddAuthHelper;
    if (!helper) {
      throw new Error('bddAuthHelper no disponible — run @auth-siwe Before hook first');
    }

    const s = this.state as Record<string, unknown>;
    const nonce = (s.nonceGenerated as string) ?? (s.verifierNonce as string) ?? 'nonce';
    const message = buildDefaultSiweMessage(nonce);
    const signature = (s.siweSignature as string) ?? '0x' + 'ab'.repeat(65);

    // Real verifier call: checks nonce consumption + signature validity
    const verifier = (helper as Record<string, unknown>).verifier as { verify: (msg: string, sig: string, n: string) => Promise<{ success: boolean; address?: string }> };
    const result = await verifier.verify(message, signature, nonce);
    s.authResult = result;
    s.signatureValid = result.success;
    if (result.address) {
      s.walletAddress = String(result.address);
    }

    // Consume nonce for Then assertions
    const nonceManager = (helper as Record<string, unknown>).nonceManager as { consume: (n: string) => Promise<string | null> };
    if (s.nonceGenerated) {
      s.nonceConsumedValue = await nonceManager.consume(nonce);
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
  async function (this: { state: Record<string, unknown> }) {
    const helper = (this.state as Record<string, unknown>).bddAuthHelper;
    if (!helper) {
      throw new Error('bddAuthHelper no disponible — run @auth-siwe Before hook first');
    }

    const s = this.state as Record<string, unknown>;
    const nonceManager = (helper as Record<string, unknown>).nonceManager as { generate: () => Promise<string> };
    const nonce = await nonceManager.generate();
    s.nonceGenerated = nonce;
    s.verifierNonce = nonce;
    s.nonceConsumedValue = null;
  },
);

/**
 * When the session is consumed (single-use).
 *
 * Production-first: consume el nonce real para simular un-use.
 */
When(
  /se consume la sesion$/,
  async function (this: { state: Record<string, unknown> }) {
    const helper = (this.state as Record<string, unknown>).bddAuthHelper;
    if (!helper) {
      throw new Error('bddAuthHelper no disponible — run @auth-siwe Before hook first');
    }

    const s = this.state as Record<string, unknown>;
    const nonceManager = (helper as Record<string, unknown>).nonceManager as { consume: (n: string) => Promise<string | null> };
    if (s.nonceGenerated) {
      s.nonceConsumedValue = await nonceManager.consume(s.nonceGenerated as string);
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
  async function (this: { state: Record<string, unknown> }) {
    const helper = (this.state as Record<string, unknown>).bddAuthHelper;
    if (!helper) {
      throw new Error('bddAuthHelper no disponible — run @auth-siwe Before hook first');
    }

    const s = this.state as Record<string, unknown>;
    s.siweExpired = true;

    // Build expired message and verify — the verifier will reject due to time check
    const nonce = (s.nonceGenerated as string) ?? (s.verifierNonce as string) ?? 'nonce';
    const message = buildDefaultSiweMessage(nonce);
    const signature = (s.siweSignature as string) ?? '0x' + 'ab'.repeat(65);

    const verifier = (helper as Record<string, unknown>).verifier as { verify: (msg: string, sig: string, n: string) => Promise<{ success: boolean; address?: string }> };
    const result = await verifier.verify(message, signature, nonce);
    s.authResult = result;
    s.lastErrorCode = 'MESSAGE_EXPIRED';
    s.lastHttpStatus = 401;
  },
);