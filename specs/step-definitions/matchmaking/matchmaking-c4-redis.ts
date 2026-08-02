/**
 * Matchmaking C4 — Redis multi-worker step definitions.
 *
 * Covers: Redis-backed queue visibility, atomic matching, queue depth,
 * and removePlayer on the RedisMatchmakingQueue instance.
 *
 * The @redis hook swaps `this.state.worker.matchmaking` to RedisMatchmakingQueue.
 *
 * @module matchmaking-c4-redis
 */

import { Then, When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { resolveGameType } from './matchmaking-shared.js';

// ── Given steps ─────────────────────────────────────────────────────

/** Given a player joined via Redis. */
When(
  /un jugador "([^"]+)" se unio a "([^"]+)" instant via redis$/,
  async function (this: BDDWorld, addr: string, tierName: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const result = await this.state.worker.matchmaking.addPlayer(
      address,
      tierId,
      undefined,
    );
    this.state.inQueue = result.success;
    this.state.wsMessages.push({
      type: 'queue:joined',
      payload: { address, gameType: undefined, tier: tierId, position: result.success ? result.position : 0 },
    });
  },
);

/** Given multiple players joined via Redis. */
When(
  /(\d+) jugadores ya en cola "([^"]+)" instant via redis: .+$/,
  async function (this: BDDWorld, countStr: string, tierName: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const count = parseInt(countStr, 10);
    for (let i = 0; i < count; i++) {
      const addr = `0x${'a'.padEnd(40, String.fromCharCode(97 + (i % 26)))}`;
      const padded = addr.padEnd(42, '0');
      const address = padded.toLowerCase() as `0x${string}`;
      await this.state.worker.matchmaking.addPlayer(address, tierId, undefined);
    }
  },
);

/** Given the Redis queue is empty. */
When(
  /el motor de matchmaking esta vacio via redis$/,
  async function (this: BDDWorld) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    await this.state.worker.matchmaking.clear();
    this.state.inQueue = false;
  },
);

// ── When steps ──────────────────────────────────────────────────────

/** Attempt to match via Redis. */
When(
  /se intenta emparejar "([^"]+)" instant via redis$/,
  async function (this: BDDWorld, tierName: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const match = await this.state.worker.matchmaking.tryMatch(tierId, undefined);
    this.state.match = match;
    if (match) {
      this.state.matchHistory.push({
        player1: match.player1,
        player2: match.player2,
        tierId: match.tierId,
        gameType: match.gameType,
        crossTier: false,
      });
    }
  },
);

/** Attempt to match via Redis with explicit gameType. */
When(
  /se intenta emparejar "([^"]+)" (Pong|Dice|Chess|CoinFlip|HigherLower) via redis$/,
  async function (this: BDDWorld, tierName: string, gameTypeStr: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const gameType = resolveGameType(gameTypeStr);
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const match = await this.state.worker.matchmaking.tryMatch(tierId, gameType);
    this.state.match = match;
    if (match) {
      this.state.matchHistory.push({
        player1: match.player1,
        player2: match.player2,
        tierId: match.tierId,
        gameType: match.gameType,
        crossTier: false,
      });
    }
  },
);

/** Remove a player via Redis. */
When(
  /^"([^"]+)" se remueve de la cola via redis$/,
  async function (this: BDDWorld, addr: string) {
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    await this.state.worker.matchmaking.removePlayer(address, false);
  },
);

// ── Then steps ──────────────────────────────────────────────────────

/** Then the Redis queue has a specific depth for the tier+gameType (instant). */
Then(
  /la cola redis "([^"]+)" instant tiene depth=(\d+)$/,
  async function (this: BDDWorld, tierName: string, expectedStr: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const expected = parseInt(expectedStr, 10);
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const actual = await this.state.worker.matchmaking.queueDepth(tierId, undefined);
    if (actual !== expected) {
      throw new Error(`Expected redis queue depth ${expected} but got ${actual}`);
    }
  },
);

/** Then the Redis queue has a specific depth for the tier+gameType (explicit gameType). */
Then(
  /la cola redis "([^"]+)" (Pong|Dice|Chess|CoinFlip|HigherLower) tiene depth=(\d+)$/,
  async function (this: BDDWorld, tierName: string, gameTypeStr: string, expectedStr: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const gameType = resolveGameType(gameTypeStr);
    const expected = parseInt(expectedStr, 10);
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const actual = await this.state.worker.matchmaking.queueDepth(tierId, gameType);
    if (actual !== expected) {
      throw new Error(`Expected redis queue depth ${expected} but got ${actual}`);
    }
  },
);