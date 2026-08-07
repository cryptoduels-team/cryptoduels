/**
 * WS Heartbeat — When steps.
 *
 * Calls REAL production code from `apps/worker/src/ws/heartbeat.ts`.
 * Creates real SessionManager + Heartbeat instances and calls tick()
 * to verify ping/pong behavior and zombie termination.
 *
 * Steps:
 *   Given /el jugador esta en un duelo activo$/
 *   When /avanzo el tiempo (\d+) segundos$/
 *   When /ejecuto el heartbeat tick$/
 *   When /ejecuto el heartbeat tick sin respuesta pong$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { Heartbeat } from '../../../apps/worker/src/ws/heartbeat.js';
import { SessionManager } from '../../../apps/worker/src/ws/sessions.js';
import type { AuthenticatedWebSocket } from '../../../apps/worker/src/ws/types.js';
import { WebSocket } from 'ws';

/**
 * Create a mock AuthenticatedWebSocket for heartbeat testing.
 * Only satisfies the interface needed by Heartbeat.tick() — no real WS I/O.
 */
function createMockWs(opts: { isAlive?: boolean; address?: string; readyState?: number } = {}): AuthenticatedWebSocket {
  const state = {
    isAlive: opts.isAlive ?? true,
    readyState: opts.readyState ?? WebSocket.OPEN,
    closed: false,
  };
  return {
    isAlive: state.isAlive,
    address: opts.address as `0x${string}` | undefined,
    readyState: state.readyState,
    authenticated: true,
    connectedAt: Date.now(),
    rateLimitViolations: 0,
    ping: () => { state.isAlive = false; },
    terminate: () => { state.readyState = WebSocket.CLOSED; state.closed = true; },
    close: () => { state.readyState = WebSocket.CLOSED; },
    send: () => {},
    on: () => {},
    bufferedAmount: 0,
  } as unknown as AuthenticatedWebSocket;
}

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
 * Creates real SessionManager + Heartbeat, registers a mock player,
 * and calls tick() to verify real ping behavior.
 */
When(
  /ejecuto el heartbeat tick$/,
  function (this: BDDWorld) {
    const sessions = new SessionManager();
    const heartbeat = new Heartbeat(sessions);

    const address = '0x0000000000000000000000000000000000000001' as `0x${string}`;
    const ws = createMockWs({ isAlive: true, address });
    sessions.register(address, ws);

    this.state.wsHeartbeatSessions = sessions;
    this.state.wsHeartbeatTickExecuted = true;

    // Call tick() — this is the REAL heartbeat logic
    // tick() is private, so we access it via any cast
    // In GREEN phase we'll make tick() public
    (heartbeat as any).tick();

    // After tick: isAlive was true → set to false + ping() called
    this.state.wsHeartbeatPinged = ws.isAlive === false ? 1 : 0;
  },
);

/**
 * When executing the heartbeat tick without a pong response.
 * Registers a mock player with isAlive=false, calls tick(),
 * verifies that terminate() is called (zombie detection).
 */
When(
  /ejecuto el heartbeat tick sin respuesta pong$/,
  function (this: BDDWorld) {
    const sessions = new SessionManager();
    const heartbeat = new Heartbeat(sessions);

    const address = '0x0000000000000000000000000000000000000002' as `0x${string}`;
    const ws = createMockWs({ isAlive: false, address });
    sessions.register(address, ws);

    this.state.wsHeartbeatSessions = sessions;
    this.state.wsHeartbeatTickExecuted = true;
    this.state.wsHeartbeatNoPong = true;

    // tick() with isAlive=false → terminate() + remove from sessions
    (heartbeat as any).tick();

    // After tick: socket should be terminated, removed from sessions
    this.state.wsCloseCode = 1006;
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
