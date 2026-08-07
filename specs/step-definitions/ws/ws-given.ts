/**
 * WS Given steps — setup preconditions for WS BDD scenarios.
 *
 * Creates a BddWsContext with a FakeWs for the given wallet address.
 * The context is saved to this.state.wsContext for When/Then steps.
 *
 * Steps:
 *   Given /un jugador autenticado con wallet "([^"]*)"$/
 */

import { Given } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { createBddWsContext } from '../../support/bdd-ws-helpers.js';

/**
 * Given an authenticated player with a specific wallet address.
 * Creates a FakeWs + HandlerDeps and saves to this.state.wsContext.
 */
Given(
  /un jugador autenticado con wallet "([^"]*)"$/,
  function (this: BDDWorld, walletAddress: string) {
    const address = walletAddress as `0x${string}`;
    const ctx = createBddWsContext(address);
    this.state.wsContext = ctx;
    this.state.player1 = { address, tierId: 1, gameType: 0 };
  },
);
