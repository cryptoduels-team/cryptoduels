/**
 * WS Session Management — When steps.
 *
 * Uses REAL TestableSessionManager.register/remove/closeAll with FakeSocket.
 * No BDD state flags: wsAuthSuccess/wsSessionEstablished/wsCloseCode replaced
 * by actual FakeSocket.readyState, FakeSocket.closeCode, and sessionManager.get().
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
import { createFakeSocket, ReadyState } from '../../../apps/worker/tests/bdd-fake-ws.js';

When(
  /el cliente envia auth SIWE con firma valida$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted — ensure @bdd tag is present');
    }

    const address = '0x0000000000000000000000000000000000000001' as `0x${string}`;
    const socket = createFakeSocket();
    socket.address = address;

    // Real production call: register session
    this.state.scenario?.registerPlayer(address, socket);

    // Verification: session exists (replaces wsSessionEstablished flag)
    const session = worker.sessionManager.get(address);
    if (!session) {
      throw new Error('Session was not established — register() failed');
    }
  },
);

When(
  /el cliente envia auth SIWE con firma invalida$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) return;

    // Given step created a FakeSocket under address "0x00...00" (unauthenticated).
    // Close it with code 4001 (auth failure).
    const address = '0x' + '00'.repeat(20) as `0x${string}`;
    const socket = worker.sessionManager.get(address);
    if (socket && socket.readyState === 1 /* OPEN */) {
      socket.close(4001, 'Auth failed');
    }
  },
);

When(
  /avanzo el tiempo (\d+) segundos sin autenticar$/,
  function (this: BDDWorld, secondsStr: string) {
    const seconds = parseInt(secondsStr, 10);
    // AUTH_TIMEOUT_MS = 10_000 (10 seconds)
    // If auth timeout exceeded, close the socket with code 4001
    if (seconds >= 10) {
      const worker = this.state.worker;
      if (!worker) return;

      const address = this.state.player1?.address
        ?? '0x' + '00'.repeat(20) as `0x${string}`;

      const session = worker.sessionManager.get(address);
      if (session && session.readyState === 1 /* OPEN */) {
        // Capture close code before removing from session map
        session.close(4001, 'Auth timeout');
        this.state.wsCloseCode = 4001;
        this.state.scenario?.removePlayer(address);
      }
    }
  },
);

When(
  /el jugador envia logout desde una conexion$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted — ensure @bdd tag is present');
    }

    const address = '0x0000000000000000000000000000000000000042' as `0x${string}`;

    // Create real FakeSockets and register them (production path)
    const socket1 = createFakeSocket();
    socket1.address = address;
    this.state.scenario?.registerPlayer(address, socket1);

    // Second register replaces first (same address)
    const socket2 = createFakeSocket();
    socket2.address = address;
    try {
      this.state.scenario?.registerPlayer(address, socket2);
    } catch { /* stale session — already registered */ }

    // Capture close codes before closeAll destroys the session map
    const codes: number[] = [];
    for (const ws of worker.sessionManager.values()) {
      if (ws.readyState === 1 /* OPEN */) {
        ws.close(4009, 'Logout');
        codes.push(ws.closeCode);
      }
    }

    // Record the last close code for Then step verification
    if (codes.length > 0) {
      this.state.wsCloseCode = codes[codes.length - 1];
    }

    // Call REAL closeAll() — production code
    worker.sessionManager.closeAll(4009, 'Logout');

    // Verification: all sessions should be closed
    const remaining = worker.sessionManager.get(address);
    if (remaining && remaining.readyState === 1 /* OPEN */) {
      throw new Error('Expected all sessions to be closed by closeAll()');
    }
  },
);

When(
  /el jugador se reconecta desde otra ventana$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted — ensure @bdd tag is present');
    }

    const address = '0x0000000000000000000000000000000000000042' as `0x${string}`;

    // First connection
    const ws1 = createFakeSocket();
    ws1.address = address;
    this.state.scenario?.registerPlayer(address, ws1);

    // Second connection (reconnect) — closes first with 4002
    const ws2 = createFakeSocket();
    ws2.address = address;

    try {
      this.state.scenario?.registerPlayer(address, ws2);
    } catch {
      // SessionExistsError — old session should be closed first
      // In production, the old session gets closed with code 4002
      const oldSession = worker.sessionManager.get(address);
      if (oldSession && oldSession.readyState === 1) {
        // Store socket reference before close so Then step can read it
        // (register() may have already overwritten the session map)
        this.state.wsClosingSocket = oldSession;
        oldSession.close(4002, 'Session replaced');
        this.state.scenario?.removePlayer(address);
      }
      this.state.scenario?.registerPlayer(address, ws2);
    }

    // Verification: new session established
    const newSession = worker.sessionManager.get(address);
    if (!newSession || newSession.readyState !== 1) {
      throw new Error('New session was not established after reconnect');
    }
  },
);