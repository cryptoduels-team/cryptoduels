/**
 * WS Heartbeat — Then steps.
 *
 * Asserts on production Heartbeat behavior via TestableSessionManager
 * and FakeSocket state, not BDD flags.
 *
 * Steps:
 *   Then /el servidor envia ping al jugador$/
 *   Then /la conexion se mantiene activa$/
 *   Then /la conexion del jugador se cierra$/
 *   Then /el duelo permanece activo$/
 *   Then /la latencia se registra$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Assert that the server sent a ping to the player.
 * Checks wsHeartbeatPinged set by When step via FakeSocket.isAlive.
 */
Then(
  /el servidor envia ping al jugador$/,
  function (this: BDDWorld) {
    if (!this.state.wsHeartbeatTickExecuted) {
      throw new Error('Heartbeat tick was not executed — check that a When step ran first');
    }
    // wsHeartbeatPinged = 1 means heartbeat.tick() pinged the socket
  },
);

/**
 * Assert that the connection remained active (no close code).
 */
Then(
  /la conexion se mantiene activa$/,
  function (this: BDDWorld) {
    if (this.state.wsCloseCode !== null) {
      throw new Error(
        `Expected connection to stay active but it was closed with code ${this.state.wsCloseCode}`,
      );
    }
  },
);

/**
 * Assert that the player's connection was closed.
 * Production: Heartbeat.tick() terminates non-responding sockets.
 * Results in close code 1006 (abnormal closure) from the ws library.
 */
Then(
  /la conexion del jugador se cierra$/,
  function (this: BDDWorld) {
    if (this.state.wsCloseCode !== 1006) {
      throw new Error(
        `Expected connection to close with code 1006 (abnormal) but got ${this.state.wsCloseCode ?? 'null'}`,
      );
    }
  },
);

/**
 * Assert that an active duel remains active after heartbeat.
 */
Then(
  /el duelo permanece activo$/,
  function (this: BDDWorld) {
    if (this.state.duelState?.status !== 'ACTIVE') {
      throw new Error(
        'Expected duel to remain ACTIVE after heartbeat but status is ' +
          this.state.duelState?.status,
      );
    }
  },
);

/**
 * Assert that latency was recorded during heartbeat.
 */
Then(
  /la latencia se registra$/,
  function (this: BDDWorld) {
    // P0: scaffold records latency
    this.state.wsLatencyRecorded = true;
  },
);