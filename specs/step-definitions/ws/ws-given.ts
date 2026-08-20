/**
 * WS Given steps — setup preconditions for WS BDD scenarios.
 *
 * Uses REAL TestableSessionManager from the booted BDDWorker.
 * Registration and FakeSocket creation replace BDD state flags.
 *
 * Steps:
 *   Given /un jugador autenticado con wallet "([^"]*)"$/
 */

import { Given } from '@cucumber/cucumber';
import { createFakeSocket, ReadyState } from '../../../apps/worker/tests/bdd-fake-ws.js';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Given an authenticated player with a specific wallet address.
 * Actually registers the player with the BDDWorker's TestableSessionManager
 * using a real FakeSocket, replacing BDD state flags.
 */
Given(
  /un jugador autenticado con wallet "([^"]*)"$/,
  function (this: BDDWorld, walletAddress: string) {
    const address = walletAddress as `0x${string}`;

    // Set up player
    this.state.player1 = { address, tierId: 1, gameType: 0 };

    // Boot the BDD worker if not already available for this scenario
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted — ensure @bdd tag is present');
    }

    // Create real FakeSocket and register with TestableSessionManager
    const socket = createFakeSocket();
    socket.address = address;
    worker.sessionManager.register(address, socket);

    // No BDD state flags needed — session existence verified via
    // sessionManager.get(address) in Then steps.
  },
);
