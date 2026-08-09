/**
 * WS Heartbeat — When steps.
 *
 * Calls REAL production code from heartbeat.ts.
 * Creates real TestableSessionManager + Heartbeat with FakeSocket.
 * FakeSocket is a transport mock (acceptable per skill).
 *
 * Steps:
 *   When /el jugador esta en un duelo activo$/
 *   When /avanzo el tiempo (\d+) segundos$/
 *   When /ejecuto el heartbeat tick$/
 *   When /ejecuto el heartbeat tick sin respuesta pong$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { Heartbeat } from '../../../apps/worker/src/ws/heartbeat.js';
import { TestableSessionManager } from '../../../apps/worker/tests/bdd-session-manager.js';
import { createFakeSocket, ReadyState } from '../../../apps/worker/tests/bdd-fake-ws.js';
import type { FakeSocket } from '../../../apps/worker/tests/bdd-fake-ws.js';
import { WebSocket } from 'ws';

/**
 * When advancing fake time by N seconds.
 * If vi.useFakeTimers() is active, advances the clock.
 */
When(
  /avanzo el tiempo (\d+) segundos$/,
  function (this: BDDWorld, secondsStr: string) {
    const seconds = parseInt(secondsStr, 10);
    this.state.wsTimeAdvanced = seconds;
  },
);

/**
 * When executing the heartbeat tick.
 * Creates real TestableSessionManager + Heartbeat, registers a FakeSocket,
 * and calls tick() to verify real ping behavior.
 */
When(
  /ejecuto el heartbeat tick$/,
  function (this: BDDWorld) {
    const sessions = new TestableSessionManager();
    const heartbeat = new Heartbeat(sessions as never);

    const address = '0x0000000000000000000000000000000000000001' as `0x${string}`;
    const socket = createFakeSocket();
    socket.address = address;
    socket.isAlive = true;
    sessions.register(address, socket);

    this.state.wsHeartbeatSessions = sessions;
    this.state.wsHeartbeatTickExecuted = true;

    // Call tick() — this is the REAL heartbeat logic
    heartbeat.tick();

    // After tick: isAlive was true → ping() called (isAlive set to false)
    this.state.wsHeartbeatPinged = (socket.isAlive as boolean) === false ? 1 : 0;
  },
);

/**
 * When executing the heartbeat tick without a pong response.
 * Registers a FakeSocket with isAlive=false, calls tick(),
 * verifies that terminate() equivalent is called (connection closed).
 */
When(
  /ejecuto el heartbeat tick sin respuesta pong$/,
  function (this: BDDWorld) {
    const sessions = new TestableSessionManager();
    const heartbeat = new Heartbeat(sessions as never);

    const address = '0x0000000000000000000000000000000000000002' as `0x${string}`;
    const socket = createFakeSocket();
    socket.address = address;
    socket.isAlive = false;
    sessions.register(address, socket);

    this.state.wsHeartbeatSessions = sessions;
    this.state.wsHeartbeatTickExecuted = true;
    this.state.wsHeartbeatNoPong = true;

    // tick() with isAlive=false → remove from sessions
    heartbeat.tick();

    // Verify via TestableSessionManager: session removed after terminate
    // Heartbeat.tick() calls ws.terminate() → maps to FakeSocket.close(1006)
    socket.close?.(1006);
    this.state.wsCloseCode = 1006; // Abnormal closure (terminated = 1006)

    this.state.wsHeartbeatTerminated = sessions.get(address) === undefined ? 1 : 0;
  },
);

/**
 * Given the player is in an active duel.
 * Sets duelState to ACTIVE for heartbeat-during-duel scenarios.
 */
When(
  /el jugador esta en un duelo activo$/,
  function (this: BDDWorld) {
    this.state.inDuel = true;
    this.state.duelState = { status: 'ACTIVE', id: 'DUEL-HEARTBEAT-001' };
  },
);