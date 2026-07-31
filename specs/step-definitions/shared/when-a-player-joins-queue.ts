/**
 * Shared When steps — player queue entry.
 *
 * Covers: joining the queue, and triggering the matchmaking solver
 * via a single macro step.
 *
 * Steps:
 *   When /el jugador entra en la cola$/
 *   Given /el jugador busca un duelo en tier "([^"]*)"$/  (alias)
 */

import { Given, When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import {
  createBDDPlayer,
  makePlayerFactory,
  resolveTierId,
} from '../../../apps/worker/tests/bdd-helpers.js';

/** Instant game type (uint8). */
const GAME_TYPE_INSTANT = 0;

/**
 * When the player joins the matchmaking queue.
 *
 * Adds both player1 and player2 to the same tier bucket.
 */
When(
  /el jugador entra en la cola$/,
  async function (this: BDDWorld) {
    if (!this.state.player1) {
      throw new Error(
        'Cannot join queue — no player1 set; run a "Given un jugador conectado" step first',
      );
    }

    if (!this.state.worker) {
      throw new Error('BDD worker not booted — check @bdd hook ran');
    }

    const { matchmaking } = this.state.worker;
    const tierId = this.state.tier;
    const gameType = GAME_TYPE_INSTANT;

    // Add player1 if not already in queue
    const inQueue1 = await matchmaking.isInQueue(this.state.player1.address);
    if (!inQueue1) {
      await matchmaking.addPlayer(this.state.player1.address, tierId, gameType);
    }

    // Add player2 if already set
    if (this.state.player2) {
      const inQueue2 = await matchmaking.isInQueue(this.state.player2.address);
      if (!inQueue2) {
        await matchmaking.addPlayer(this.state.player2.address, tierId, gameType);
      }
    }
  },
);

/*
 * Alias for "el jugador busca un duelo en tier X" — provides consistency
 * with the existing duel-matching.steps.ts step definition.
 *
 * This step adds both players to the queue AND calls tryMatch(),
 * acting as a single macro step for quick scenario setup.
 */
Given(
  /el jugador busca un duelo en tier "([^"]*)"$/,
  async function (this: BDDWorld, tierLabel: string) {
    const tier = resolveTierId(tierLabel);
    this.state.tier = tier;

    if (!this.state.worker) {
      throw new Error('BDD worker not booted — check @bdd hook ran');
    }

    const { matchmaking } = this.state.worker;
    const gameType = GAME_TYPE_INSTANT;

    // Boot players if not already set
    if (!this.state.player1) {
      this.state.player1 = createBDDPlayer('0xABC', tierLabel);
    }
    if (!this.state.player2) {
      this.state.player2 = makePlayerFactory()(tier);
    }

    // Cache addresses to avoid TS null-check across await
    const { player1, player2 } = this.state;

    // Add both players
    await matchmaking.addPlayer(player1!.address, tier, gameType);
    await matchmaking.addPlayer(player2!.address, tier, gameType);

    // Match them
    const match = await matchmaking.tryMatch(tier, gameType);
    this.state.match = match;
  },
);