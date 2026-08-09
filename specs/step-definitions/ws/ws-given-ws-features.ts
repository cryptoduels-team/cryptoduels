/**
 * WS Protocol Features — Given steps (shared across rate-limiting, heartbeat, session).
 *
 * Covers: unauthenticated connection, multi-connection, and session-active players.
 *
 * Uses REAL TestableSessionManager via FakeSocket for registration.
 *
 * Step lines:
 *   Given /una conexion WS abierta sin autenticar$/
 *   Given /un jugador "([^"]+)" con (\d+) conexiones WS abiertas$/
 *   Given /un jugador "([^"]+)" con sesion activa$/
 */

import { Given } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { createBDDPlayer } from '../../../apps/worker/tests/bdd-helpers.js';
import { createFakeSocket, ReadyState } from '../../../apps/worker/tests/bdd-fake-ws.js';

/**
 * Sets up a WS connection without player1 (auth not yet done).
 * Creates a FakeSocket registered in the TestableSessionManager.
 */
Given(
  /una conexion WS abierta sin autenticar$/,
  function (this: BDDWorld) {
    this.state.player1 = null;

    const worker = this.state.worker;
    if (!worker) return;

    const address = '0x' + '00'.repeat(20) as `0x${string}`;
    const socket = createFakeSocket();
    socket.address = address;
    try {
      worker.sessionManager.register(address, socket);
    } catch { /* stale session — already registered, ignore */ }
  },
);

/**
 * Given a player with N open WS connections.
 * Registers N FakeSockets under the same address in TestableSessionManager.
 */
Given(
  /un jugador "([^"]+)" con (\d+) conexiones WS abiertas$/,
  function (this: BDDWorld, playerId: string, connectionCountStr: string) {
    const player = createBDDPlayer(playerId);
    this.state.player1 = player;

    const worker = this.state.worker;
    if (!worker) return;

    const count = parseInt(connectionCountStr, 10);
    for (let i = 0; i < count; i++) {
      const socket = createFakeSocket();
      socket.address = player.address;
      try {
        worker.sessionManager.register(player.address, socket);
      } catch { /* stale session — already registered, ignore */ }
    }
  },
);

/**
 * Given a named player with an active session.
 * Registers one FakeSocket in TestableSessionManager.
 */
Given(
  /un jugador "([^"]+)" con sesion activa$/,
  function (this: BDDWorld, playerId: string) {
    const player = createBDDPlayer(playerId);
    this.state.player1 = player;

    const worker = this.state.worker;
    if (!worker) return;

    const socket = createFakeSocket();
    socket.address = player.address;
    try {
      worker.sessionManager.register(player.address, socket);
    } catch { /* stale session — already registered, ignore */ }
  },
);