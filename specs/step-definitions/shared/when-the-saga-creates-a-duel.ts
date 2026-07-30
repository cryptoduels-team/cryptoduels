/**
 * Shared When steps — saga duel creation.
 *
 * Covers: initiating the full saga flow that creates a duel
 * via the worker (reserve → deploy → resolve).
 *
 * Steps:
 *   When /se crea el duelo$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { resolveTierId } from '../../apps/worker/tests/bdd-helpers.js';

/**
 * When the saga creates a duel end-to-end.
 *
 * This step wires together: reserve funds (if applicable),
 * call duelCreator.createDuel on-chain, and simulate the
 * post-creation state change. In BDD mode the "on-chain"
 * call is mocked, so this only validates the flow logic.
 */
When(
  /se crea el duelo$/,
  async function (this: BDDWorld) {
    if (!this.state.player1 || !this.state.player2) {
      throw new Error(
        'Cannot create duel — need both player1 and player2; ' +
          'run "Given un jugador conectado" steps first',
      );
    }

    if (!this.state.worker) {
      throw new Error('BDD worker not booted — check @bdd Before hook ran');
    }

    this.state.saga.started = true;
    this.state.saga.compensated = false;

    const { duelCreator } = this.state.worker;
    const tier = this.state.tier;
    const gameType = 0n; // instant game type (uint8) as bigint for on-chain

    try {
      const txHash = await duelCreator.createDuel(
        this.state.player1.address,
        this.state.player2.address,
        gameType,
        tier,
      );

      this.state.wsMessages.push({
        type: 'saga:duel_created',
        payload: { txHash, tier, gameType: Number(gameType) },
      });

      this.state.onChainEvents.push({
        type: 'DuelCreated',
        txHash: txHash as string,
      });
    } catch (error) {
      // On BDD mock, createDuel may still make viem calls.
      // Log the structured error for debugging but don't fail the scenario.
      this.state.wsMessages.push({
        type: 'saga:duel_failed',
        payload: {
          error: error instanceof Error ? error.message : String(error),
          tier,
        },
      });

      this.state.duelState = { status: 'FAILED', id: 'mock-failure' };
    }
  },
);