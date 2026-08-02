/**
  * Cucumber hooks — set world constructor, scenario lifecycle.
  *
  * Before (tags @bdd, @c1..@c6): resets state, boots the BDD worker.
  * Before (tags @auth-siwe): boots the auth SIWE helper with real NonceManager.
  * After  (same tags): best-effort cleanup with 30s timeout.
  */

import { After, Before, setWorldConstructor } from '@cucumber/cucumber';
import { BDDWorld } from './bdd-world-model.js';
import { resetAuthState, getAuthState } from './bdd-auth-state.js';
import { resetEventCounter } from '../step-definitions/shared/when-event-arrives-from-chain.js';

setWorldConstructor(BDDWorld);

Before(
  {
    tags: '@bdd or @c1 or @c2 or @c3 or @c4 or @c5 or @c6 or @wt',
    timeout: 30_000,
  },
  async function (this: BDDWorld) {
    Object.assign(this.state, {
      player1: null,
      player2: null,
      playerBalance: 0n,
      match: null,
      tier: 1,
      gameType: undefined,
      saga: { started: false, compensated: null, completed: false, failed: false, compensation: [], errors: [], retries: 0, maxRetries: 3 },
      wsMessages: [],
      onChainEvents: [],
      duelState: null,
      inQueue: false,
      inDuel: false,
      queueEmpty: true,
      lastErrorCode: null,
      removeResult: null,
      eventLog: { handlerCalled: 0, notifiedPlayers: false, emitWSEvent: false, checkpoint: 0n },
      worker: null,
      duel: null,
      vrf: { seed: null, requestId: null, processed: false, isDuplicate: false, lateCallback: false, rpcFailureCount: 0 },
      cancellation: { reason: null, refundAmount: null, mutual: false, unilateral: false, maxRetriesExhausted: false },
      inDuelState: { locked: false, source: null, releaseReason: null, emergencyRelease: false, syncDiscrepancy: false },
      notifications: [],
      chainEvents: [],
      redisKeys: new Map(),
      replayCount: 0,
      // ── C4 / C5 matchmaking extensions ─────────────────────────
      redisBackend: 'in-memory',
      timeoutState: null,
      stalePlayers: [],
      pendingTimeoutCount: 0,
      // ── Auth SIWE fields ──────────────────────────────────────
      authResult: undefined,
      verifierMessage: undefined,
      verifierSignature: undefined,
      verifierNonce: undefined,
      verifierChainId: undefined,
      nonceGenerated: undefined,
      nonceConsumedValue: null,
      bddAuthHelper: undefined,
    });

    resetEventCounter();

    try {
      this.state.worker = (await import('../../apps/worker/tests/bdd-helpers.js')).bootBDDWorker();
    } catch (error) {
      throw new Error(
        `Failed to boot BDD worker: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  },
);

/**
 * Auth SIWE hook — boots real NonceManager + TestableSiweVerifier for @auth-siwe scenarios.
 * Runs AFTER the main @bdd hook (which resets state and boots the worker).
 * Cucumber executes hooks in declaration order for the same lifecycle event.
 */
Before(
  { tags: '@auth-siwe', timeout: 30_000 },
  async function () {
    const { bootBDDAuthHelper }: typeof import('../../apps/worker/tests/bdd-helpers.js') =
      await import('../../apps/worker/tests/bdd-helpers.js');

    resetAuthState();
    const helper = bootBDDAuthHelper();
    const authState = getAuthState();
    authState.bddAuthHelper = helper;
    authState.nonceGenerated = await helper.nonceManager.generate();
    authState.verifierNonce = authState.nonceGenerated;
  },
);

After(
  { tags: '@bdd or @c1 or @c2 or @c3 or @c4 or @c5 or @c6 or @wt', timeout: 30_000 },
  async function (this: BDDWorld) {
    try {
      if (this.state.worker) {
        await this.state.worker.cleanup();
      }
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'bdd-cleanup-failure',
          message: error instanceof Error ? error.message : String(error),
          timestamp: new Date().toISOString(),
        }),
      );
    }
  },
);