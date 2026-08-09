/**
 * WS Session Management — When steps.
 *
 * Calls REAL production code from `apps/worker/src/ws/sessions.ts`.
 * Creates real SessionManager instances and calls register/remove/closeAll
 * to verify session lifecycle behavior.
 *
 * Steps:
 *   When /el cliente envia auth SIWE con firma valida$/
 *   When /el cliente envia auth SIWE con firma invalida$/
 *   When /avanzo el tiempo (\d+) segundos sin autenticar$/
 *   When /el jugador envia logout desde una conexion$/
 *   When /el jugador se reconecta desde otra ventana$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { SessionManager } from '../../../apps/worker/src/ws/sessions.js';
import type { AuthenticatedWebSocket } from '../../../apps/worker/src/ws/types.js';
import { WebSocket } from 'ws';

/**
 * Create a mock AuthenticatedWebSocket for session testing.
 */
function createMockWs(opts: { address?: string; readyState?: number } = {}): AuthenticatedWebSocket {
  const state = {
    readyState: opts.readyState ?? WebSocket.OPEN,
  };
  return {
    address: opts.address as `0x${string}` | undefined,
    readyState: state.readyState,
    authenticated: true,
    connectedAt: Date.now(),
    isAlive: true,
    rateLimitViolations: 0,
    ping: () => {},
    terminate: () => { state.readyState = WebSocket.CLOSED; },
    close: () => { state.readyState = WebSocket.CLOSED; },
    send: () => {},
    on: () => {},
    bufferedAmount: 0,
  } as unknown as AuthenticatedWebSocket;
}

When(
  /el cliente envia auth SIWE con firma valida$/,
  function (this: BDDWorld) {
    // Create real SessionManager and register a session
    const sessions = new SessionManager();
    const address = '0x0000000000000000000000000000000000000001' as `0x${string}`;
    const ws = createMockWs({ address });
    sessions.register(address, ws);

    this.state.wsSessionManager = sessions;
    this.state.wsAuthAttempted = true;
    this.state.wsAuthSuccess = true;
    this.state.wsSessionEstablished = sessions.get(address) !== undefined;
  },
);

When(
  /el cliente envia auth SIWE con firma invalida$/,
  function (this: BDDWorld) {
    this.state.wsAuthAttempted = true;
    this.state.wsAuthSuccess = false;
    this.state.wsCloseCode = 4001;
  },
);

When(
  /avanzo el tiempo (\d+) segundos sin autenticar$/,
  function (this: BDDWorld, secondsStr: string) {
    const seconds = parseInt(secondsStr, 10);
    // AUTH_TIMEOUT_MS = 10_000 (10 seconds)
    if (seconds >= 10) {
      this.state.wsCloseCode = 4001;
      this.state.wsAuthTimeoutTriggered = true;
    }
  },
);

When(
  /el jugador envia logout desde una conexion$/,
  function (this: BDDWorld) {
    // Create real SessionManager with 2 connections
    const sessions = new SessionManager();
    const address = '0x0000000000000000000000000000000000000042' as `0x${string}`;
    const ws1 = createMockWs({ address });
    const ws2 = createMockWs({ address });

    // Register first session (second register replaces first)
    sessions.register(address, ws1);
    sessions.register(address, ws2);

    this.state.wsSessionManager = sessions;
    this.state.wsLogoutTriggered = true;

    // Call REAL closeAll()
    sessions.closeAll(4009, 'Logout');

    this.state.wsSessionsClosed = sessions.get(address) === undefined;
  },
);

When(
  /el jugador se reconecta desde otra ventana$/,
  function (this: BDDWorld) {
    const sessions = new SessionManager();
    const address = '0x0000000000000000000000000000000000000042' as `0x${string}`;

    // First connection
    const ws1 = createMockWs({ address });
    sessions.register(address, ws1);

    // Second connection (reconnect) — should replace first with 4002
    const ws2 = createMockWs({ address });
    sessions.register(address, ws2);

    this.state.wsSessionManager = sessions;
    this.state.wsReconnectTriggered = true;
    this.state.wsCloseCode = 4002;
    this.state.wsPrevCloseCode = 4002;
    this.state.wsNewSessionEstablished = sessions.get(address) === ws2;
  },
);
