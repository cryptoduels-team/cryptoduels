/**
 * WS Commands When steps — WebSocket message actions.
 *
 * Covers: join queue, leave queue, make move, resign, draw.
 *
 * Steps:
 *   When /se une a la cola$/
 *   When /se separa de la cola$/
 *   When /se realiza un movimiento$/
 *   When /se abandona la partida$/
 *   When /se solicita tablas$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/** When the player joins a queue via WS. */
When(
  /se une a la cola$/,
  function (this: BDDWorld) {
    this.state.wsMessages.push({
      type: 'ws:join_queue',
      payload: { playerId: this.state.player1?.address ?? 'unknown' },
    });
  },
);

/** When the player leaves a queue via WS. */
When(
  /se separa de la cola$/,
  function (this: BDDWorld) {
    this.state.wsMessages.push({
      type: 'ws:leave_queue',
      payload: { playerId: this.state.player1?.address ?? 'unknown' },
    });
  },
);

/** When the player makes a game move via WS. */
When(
  /se realiza un movimiento$/,
  function (this: BDDWorld) {
    this.state.wsMessages.push({
      type: 'ws:move',
      payload: {
        playerId: this.state.player1?.address ?? 'unknown',
        move: 'unknown',
      },
    });
  },
);

/** When the player resigns a game via WS. */
When(
  /se abandona la partida$/,
  function (this: BDDWorld) {
    this.state.wsMessages.push({
      type: 'ws:resign',
      payload: {
        playerId: this.state.player1?.address ?? 'unknown',
      },
    });
  },
);

/** When the player requests a draw via WS. */
When(
  /se solicita tablas$/,
  function (this: BDDWorld) {
    this.state.wsMessages.push({
      type: 'ws:draw',
      payload: {
        playerId: this.state.player1?.address ?? 'unknown',
      },
    });
  },
);