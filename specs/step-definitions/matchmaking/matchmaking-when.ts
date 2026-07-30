/**
 * Matchmaking When steps — queue operations.
 *
 * Covers: adding, leaving, matching, depth queries, clearing.
 *
 * Steps:
 *   When /el jugador se a~nade a la cola$/
 *   When /el jugador abandona la cola$/
 *   When /se intenta emparejar$/
 *   When /se consulta la profundidad de la cola$/
 *   When /se limpia la cola$/
 *   When /se elimina el duelo$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/** When the player is added to the queue (explicit). */
When(
  /el jugador se anade a la cola$/,
  async function (this: BDDWorld) {
    if (!this.state.player1) {
      throw new Error('No player1 — run "Given un jugador conectado" first');
    }
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    await this.state.worker.matchmaking.addPlayer(
      this.state.player1.address,
      this.state.tier,
      0,
    );
  },
);

/** When the player voluntarily leaves the queue. */
When(
  /el jugador abandona la cola$/,
  async function (this: BDDWorld) {
    if (!this.state.player1) {
      throw new Error('No player1 — run "Given un jugador conectado" first');
    }
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    await this.state.worker.matchmaking.removePlayer(this.state.player1.address, false);
  },
);

/** Attempt to match players in the current tier. */
When(
  /se intenta emparejar$/,
  async function (this: BDDWorld) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const match = await this.state.worker.matchmaking.tryMatch(this.state.tier, 0);
    this.state.match = match;
  },
);

/** Query the queue depth for the current tier. */
When(
  /se consulta la profundidad de la cola$/,
  async function (this: BDDWorld) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const depth = await this.state.worker.matchmaking.queueDepth(this.state.tier, 0);
    this.state.wsMessages.push({
      type: 'queue:depth',
      payload: { tier: this.state.tier, depth },
    });
  },
);

/** Clear the entire queue. */
When(
  /se limpia la cola$/,
  async function (this: BDDWorld) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    await this.state.worker.matchmaking.clear();
    this.state.wsMessages.push({ type: 'queue:cleared', payload: {} });
  },
);

/** Clear duel state for a player. */
When(
  /se elimina el duelo$/,
  async function (this: BDDWorld) {
    if (!this.state.player1) {
      throw new Error('No player1 — cannot clear duel');
    }
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    await this.state.worker.matchmaking.clearDuel(this.state.player1.address);
  },
);