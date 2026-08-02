/**
 * Matchmaking C2 — Matching step definitions (FIFO, gameType filter, cross-tier).
 *
 * Covers: tryMatch FIFO ordering, gameType filtering, cross-tier matching
 * via tryMatchTiered, queue depth assertions after matching.
 *
 * @module matchmaking-c2-matching
 */

import { Then, When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { resolveGameType } from './matchmaking-shared.js';

// ── When steps ──────────────────────────────────────────────────────

/** Attempt to match players in the current tier+gameType (same-tier). */
When(
  /se intenta emparejar "([^"]+)" instant$/,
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

/** Attempt to match players in the current tier+gameType (explicit gameType). */
When(
  /se intenta emparejar "([^"]+)" (Pong|Dice|Chess|CoinFlip|HigherLower)$/,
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

/** Attempt tiered matching (cross-tier fallback). */
When(
  /se intenta emparejar tiered "([^"]+)" instant$/,
  async function (this: BDDWorld, tierName: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const match = await this.state.worker.matchmaking.tryMatchTiered(tierId, undefined);
    this.state.match = match;
    if (match) {
      this.state.matchHistory.push({
        player1: match.player1,
        player2: match.player2,
        tierId: match.tierId,
        gameType: match.gameType,
        crossTier: match.crossTier ?? false,
      });
    }
  },
);

// ── Then steps ──────────────────────────────────────────────────────

/** Then the match has player1 and player2. */
Then(
  /el match tiene player1 y player2$/,
  function (this: BDDWorld) {
    if (this.state.matchHistory.length === 0 || !this.state.match) {
      throw new Error('Expected a match but got none');
    }
    if (!this.state.match.player1 || !this.state.match.player2) {
      throw new Error('Expected match to have both players');
    }
  },
);

/** Then player1 was enqueued before player2 (FIFO). */
Then(
  /player1 fue encolado antes que player2$/,
  function (this: BDDWorld) {
    const match = this.state.match;
    if (!match) {
      throw new Error('No match — cannot verify FIFO order');
    }
    // FIFO guarantee: the first enqueued player must appear as player1.
    // We verify this by checking that player1's address matches the first
    // queue:joined message's address (the first player to join).
    const firstJoin = this.state.wsMessages.find((m) => m.type === 'queue:joined');
    if (firstJoin) {
      const firstAddress = (firstJoin.payload as { address: string }).address;
      if (match.player1 !== firstAddress) {
        throw new Error(
          `FIFO violation: first enqueued (${firstAddress}) != match player1 (${match.player1})`,
        );
      }
    }
    // Also verify distinct players (degenerate case)
    if (match.player1 === match.player2) {
      throw new Error('FIFO violation: same player matched twice');
    }
  },
);

/** Then the queue has a specific depth for the tier+gameType. */
Then(
  /la cola "([^"]+)" instant tiene depth=(\d+)$/,
  async function (this: BDDWorld, tierName: string, expectedStr: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const expected = parseInt(expectedStr, 10);
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const actual = await this.state.worker.matchmaking.queueDepth(tierId, undefined);
    if (actual !== expected) {
      throw new Error(`Expected queue depth ${expected} but got ${actual}`);
    }
  },
);

/** Then the queue has a specific depth for the tier+gameType (explicit gameType). */
Then(
  /la cola "([^"]+)" (Pong|Dice|Chess|CoinFlip|HigherLower) tiene depth=(\d+)$/,
  async function (this: BDDWorld, tierName: string, gameTypeStr: string, expectedStr: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const gameType = resolveGameType(gameTypeStr);
    const expected = parseInt(expectedStr, 10);
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const actual = await this.state.worker.matchmaking.queueDepth(tierId, gameType);
    if (actual !== expected) {
      throw new Error(`Expected queue depth ${expected} but got ${actual}`);
    }
  },
);

/** Then the match has a specific gameType. */
Then(
  /el match tiene gameType=(Pong|Dice|Chess|CoinFlip|HigherLower)$/,
  function (this: BDDWorld, gameTypeStr: string) {
    const match = this.state.match;
    if (!match) {
      throw new Error('No match — cannot verify gameType');
    }
    const expected = resolveGameType(gameTypeStr);
    if (match.gameType !== expected) {
      throw new Error(`Expected gameType ${expected} but got ${match.gameType}`);
    }
  },
);

/** Then the match has crossTier=true. */
Then(
  /el match tiene crossTier=true$/,
  function (this: BDDWorld) {
    const match = this.state.match;
    if (!match) {
      throw new Error('No match — cannot verify crossTier');
    }
    if (match.crossTier !== true) {
      throw new Error(`Expected crossTier=true but got ${match.crossTier ?? false}`);
    }
  },
);

/** Then the match has crossTier=false. */
Then(
  /el match tiene crossTier=false$/,
  function (this: BDDWorld) {
    const match = this.state.match;
    if (!match) {
      throw new Error('No match — cannot verify crossTier');
    }
    if (match.crossTier !== false) {
      throw new Error(`Expected crossTier=false but got ${match.crossTier ?? true}`);
    }
  },
);

/** Then there is no match. */
Then(
  /no hay match$/,
  function (this: BDDWorld) {
    const lastMatch = this.state.matchHistory[this.state.matchHistory.length - 1];
    if (lastMatch) {
      throw new Error(`Expected no match but got one: ${lastMatch.player1} vs ${lastMatch.player2}`);
    }
  },
);