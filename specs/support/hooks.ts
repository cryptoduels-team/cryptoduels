/**
 * Cucumber hooks — set world constructor, scenario lifecycle.
 *
 * Before (tag @bdd): resets state and boots the BDD worker.
 * After  (tag @bdd): best-effort cleanup with 30s timeout.
 */

import { After, Before, setWorldConstructor } from '@cucumber/cucumber';
import { BDDWorld } from './bdd-world-model.js';
import { resetEventCounter } from '../step-definitions/shared/when-event-arrives-from-chain.js';

setWorldConstructor(BDDWorld);

Before(
  { tags: '@bdd' },
  async function (this: BDDWorld) {
    Object.assign(this.state, {
      player1: null,
      player2: null,
      playerBalance: 0n,
      match: null,
      tier: 1,
      saga: { started: false, compensated: null },
      wsMessages: [],
      onChainEvents: [],
      duelState: null,
      eventLog: { handlerCalled: 0, notifiedPlayers: false, emitWSEvent: false, checkpoint: 0n },
      worker: null,
    });
    resetEventCounter();

    try {
      const { bootBDDWorker } = await import('../../apps/worker/tests/bdd-helpers.js');
      this.state.worker = bootBDDWorker();
    } catch (error) {
      throw new Error(
        `Failed to boot BDD worker: ${error instanceof Error ? error.message : error}`,
      );
    }
  },
);

After(
  { tags: '@bdd', timeout: 30_000 },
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