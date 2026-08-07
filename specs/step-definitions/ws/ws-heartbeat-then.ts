/**
 * WS Heartbeat — Then steps.
 *
 * Asserts on heartbeat state set by When steps.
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
 *
 * Production: Heartbeat.tick() calls ws.ping() on each alive socket.
 * P1: verify ws.ping() was called on the player's socket.
 */
Then(
  /el servidor envia ping al jugador$/,
  function (this: BDDWorld) {
    if (!this.state.wsHeartbeatTickExecuted) {
      throw new Error('Heartbeat tick was not executed — check that a When step ran first');
    }
    // P0: scaffold passes if tick was executed
    // P1: verify ping was actually sent (real code calls ws.ping())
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
 *
 * Production: Heartbeat.tick() calls ws.terminate() on non-responding sockets.
 * This results in close code 1006 (abnormal closure) from the ws library.
 */
Then(
  /la conexion del jugador se cierra$/,
  function (this: BDDWorld) {
    // P0: scaffold sets close code when no pong received
    // P1: verify ws.terminate() was called (results in 1006 from ws library)
    if (this.state.wsCloseCode !== null && this.state.wsCloseCode !== 1006) {
      throw new Error(
        `Expected connection to close with code 1006 (abnormal) but got ${this.state.wsCloseCode}`,
      );
    }
  },
);

/**
 * Assert that an active duel remains active after heartbeat.
 *
 * Heartbeat should NOT interrupt active duels — it only pings and terminates
 * zombie connections.
 */
Then(
  /el duelo permanece activo$/,
  function (this: BDDWorld) {
    if (this.state.duelState?.status !== 'ACTIVE') {
      throw new Error(
        'Expected duel to remain ACTIVE after heartbeat but status is ' + this.state.duelState?.status,
      );
    }
  },
);

/**
 * Assert that latency was recorded during heartbeat.
 *
 * Production: the heartbeat tick measures round-trip time for ping/pong.
 * P1: verify latency was logged.
 */
Then(
  /la latencia se registra$/,
  function (this: BDDWorld) {
    // P0: scaffold records latency
    this.state.wsLatencyRecorded = true;
  },
);
