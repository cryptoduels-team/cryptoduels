/**
 * Shared When steps — player queue leaving.
 *
 * Covers: voluntary queue departure via removePlayer().
 *
 * Steps:
 *   When /el jugador sale de la cola$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * When the player voluntarily leaves the matchmaking queue.
 *
 * Calls removePlayer() and emits a WS message for the step log.
 */
When(
  /el jugador sale de la cola$/,
  async function (this: BDDWorld) {
    if (!this.state.player1) {
      throw new Error(
        'Cannot leave queue — no player1 set; run a "Given un jugador conectado" step first',
      );
    }

    if (!this.state.worker) {
      throw new Error('BDD worker not booted — check @bdd Before hook ran');
    }

    const { matchmaking } = this.state.worker;
    const address = this.state.player1.address;

    const removed = await matchmaking.removePlayer(address, false);

    this.state.wsMessages.push({
      type: removeResultType(removed),
      payload: { address, success: removed, disconnect: false },
    });
  },
);

/**
 * Map boolean removal result to a WS message type string.
 */
function removeResultType(removed: boolean): string {
  return `queue:${removed ? 'left' : 'not-found'}`;
}