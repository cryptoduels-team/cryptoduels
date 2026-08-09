/**
 * WS Protocol Features — Given steps (shared across rate-limiting, heartbeat, session).
 *
 * Covers: unauthenticated connection, multi-connection, and session-active players.
 *
 * NOTE: 'un jugador autenticado con wallet' is defined in ws-given.ts — using
 * createBddWsContext for FakeWs + HandlerDeps compatibility.
 *
 * Step lines:
 *   Given /una conexion WS abierta sin autenticar$/
 *   Given /un jugador "([^"]+)" con (\d+) conexiones WS abiertas$/
 *   Given /un jugador "([^"]+)" con sesion activa$/
 */

import { Given } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { createBDDPlayer } from '../../../apps/worker/tests/bdd-helpers.js';

/**
 *
 * Sets up a fresh connection state without player1 (auth not yet done).
 * Used by session management scenarios that test pre-auth behavior.
 */
Given(
  /una conexion WS abierta sin autenticar$/,
  function (this: BDDWorld) {
    this.state.player1 = null;
    this.state.wsAuthAttempted = false;
    this.state.wsAuthSuccess = false;
    this.state.wsCloseCode = null;
  },
);

/**
 * Given a player with N open WS connections.
 *
 * Sets up a named player with multi-connection state for logout / session
 * replacement scenarios.
 */
Given(
  /un jugador "([^"]+)" con (\d+) conexiones WS abiertas$/,
  function (this: BDDWorld, playerId: string, connectionCount: string) {
    this.state.player1 = createBDDPlayer(playerId);
    this.state.wsAuthAttempted = true;
    this.state.wsAuthSuccess = true;
    this.state.wsCloseCode = null;
    this.state.wsMultiConnectionCount = parseInt(connectionCount, 10);
  },
);

/**
 * Given a named player with an active session.
 *
 * Sets up a named player for session replacement scenarios.
 */
Given(
  /un jugador "([^"]+)" con sesion activa$/,
  function (this: BDDWorld, playerId: string) {
    this.state.player1 = createBDDPlayer(playerId);
    this.state.wsAuthAttempted = true;
    this.state.wsAuthSuccess = true;
    this.state.wsCloseCode = null;
  },
);
