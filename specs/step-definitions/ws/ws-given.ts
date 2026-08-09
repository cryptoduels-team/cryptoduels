/**
 * WS Given steps — setup preconditions for WS BDD scenarios.
 *
 * Creates a BddWsContext with a FakeWs for the given wallet address.
 * The context is saved to this.state.wsContext for When/Then steps.
 * Also sets auth state for rate-limit / heartbeat / session scenarios.
 *
 * Steps:
 *   Given /un jugador autenticado con wallet "([^"]*)"$/
 */

import { Given } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { createBddWsContext } from '../../support/bdd-ws-helpers.js';

/**
 * Given an authenticated player with a specific wallet address.
 * Creates a FakeWs + HandlerDeps, saves to this.state.wsContext,
 * and marks auth state for downstream When/Then steps.
 */
Given(
  /un jugador autenticado con wallet "([^"]*)"$/,
  function (this: BDDWorld, walletAddress: string) {
    const address = walletAddress as `0x${string}`;
    const ctx = createBddWsContext(address);
    this.state.wsContext = ctx;
    this.state.player1 = { address, tierId: 1, gameType: 0 };
    // Auth state required by rate-limiting, heartbeat, and session scenarios
    this.state.wsAuthAttempted = true;
    this.state.wsAuthSuccess = true;
    this.state.wsCloseCode = null;
  },
);
