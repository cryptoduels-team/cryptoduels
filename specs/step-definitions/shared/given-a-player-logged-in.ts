/**
 * Shared Given steps — player login and wallet setup.
 *
 * Covers: connected wallet, balance, active duel, queue joining.
 *
 * Steps:
 *   Given /un jugador conectado con wallet "([^"]*)"/
 *   Given /un jugador con balance "([^"]*)" USDC$/
 *   Given /un jugador en duelo activo$/
 *   Given /un jugador en la cola "([^"]*)"/
 */

import { Given } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { createBDDPlayer, resolveTierId, ETH_ADDRESS_LENGTH } from '../../../apps/worker/tests/bdd-helpers.js';

/**
 * Given a connected player with a wallet label.
 *
 * Stores the player in state.player1 without adding to any queue.
 */
Given(
  /un jugador conectado con wallet "([^"]*)"/,
  function (this: BDDWorld, wallet: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted — check @bdd Before hook ran');
    }
    this.state.player1 = createBDDPlayer(wallet);
  },
);

/**
 * Given a player with a USDC balance.
 *
 * Parses the numeric amount string into BigInt (6 decimal precision)
 * and stores it in state.playerBalance.
 */
Given(
  /un jugador con balance "([^"]*)" USDC$/,
  function (this: BDDWorld, amountStr: string) {
    // BigInt arithmetic for USDC precision — never use Number.parseInt/parseFloat
    // on amounts that map to currency values.
    if (!/^\d+$/.test(amountStr)) {
      throw new Error(`Invalid balance amount: "${amountStr}" — must be a non-negative integer`);
    }
    if (amountStr.length > 18) {
      throw new Error(`Balance amount too large: "${amountStr}" — max 78 undecillion USDC`);
    }
    this.state.playerBalance = BigInt(amountStr) * 1_000_000n;

    if (!this.state.worker) {
      throw new Error('BDD worker not booted — check @bdd Before hook ran');
    }

if (!this.state.player1) {
      // TEST FIXTURE: deterministic fallback address for BDD scenarios.
      // Hex-safe pattern padded to 42 characters (EIP-55 test address).
      const seed = 'DeAdBeEf00000000000000000000000000000000';
      const fallback = '0x' + seed.padEnd(40, 'a') as `0x${string}`;
      this.state.player1 = createBDDPlayer(fallback);
    }
  },
);

/**
 * Given a player already in an active duel.
 *
 * Sets state.duelState to mark the player as engaged in a duel.
 */
Given(
  /un jugador en duelo activo$/,
  function (this: BDDWorld) {
    if (!this.state.player1) {
      throw new Error(
        'Cannot set duel-active flag — no player1 set; run a "Given un jugador conectado" step first',
      );
    }
    this.state.duelState = { status: 'ACTIVE', id: `duel-${this.state.player1.address.slice(-8)}` };
  },
);

/**
 * Given a player added to a specific tier queue.
 *
 * Directly calls matchmaking.addPlayer() and stores the result
 * in state.wsMessages for later assertions.
 */
Given(
  /un jugador en la cola "([^"]*)"/,
  async function (this: BDDWorld, tierLabel: string) {
    if (!this.state.player1) {
      throw new Error(
        'Cannot add player to queue — no player1 set; run a "Given un jugador conectado" step first',
      );
    }

    const tier = resolveTierId(tierLabel);
    this.state.tier = tier;

    if (!this.state.worker) {
      throw new Error('BDD worker not booted — check @bdd Before hook ran');
    }

    const result = await this.state.worker.matchmaking.addPlayer(
      this.state.player1.address,
      tier,
      0,
    );

    this.state.wsMessages.push({
      type: `queue:${result.success ? 'joined' : 'error'}`,
      payload: { address: this.state.player1.address, tier, success: result.success },
    });
  },
);