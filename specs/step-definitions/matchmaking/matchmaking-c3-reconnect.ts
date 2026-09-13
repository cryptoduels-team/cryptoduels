/**
 * Matchmaking C3 ÔÇö Reconnect step definitions (grace period, reconnection).
 *
 * Covers: grace period restoration on reconnect, grace period expiry,
 * ALREADY_IN_DUEL on reconnect during duel, tier change on reconnect.
 *
 * @module matchmaking-c3-reconnect
 */

import { Given, Then, When } from '@cucumber/cucumber';
import { backoffDelay } from '../../../apps/worker/src/infra/backoff.js';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { resolveGameType } from './matchmaking-shared.js';

// ÔöÇÔöÇ When steps ÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇ

/** Player disconnects from the queue (enters grace period). */
When(/^"([^"]+)" se desconecta de la cola$/, async function (this: BDDWorld, addr: string) {
  const padded = addr.padEnd(42, '0');
  const address = padded.toLowerCase() as `0x${string}`;
  if (!this.state.worker) {
    throw new Error('BDD worker not booted');
  }
  const removed = await this.state.worker.matchmaking.removePlayer(address, true);
  this.state.graceState = { address, disconnected: removed, expired: false };
});

/** Player disconnects from the queue (alternative pattern: "el jugador X se desconecta"). */
When(/^el jugador "([^"]+)" se desconecta$/, async function (this: BDDWorld, addr: string) {
  const padded = addr.padEnd(42, '0');
  const address = padded.toLowerCase() as `0x${string}`;
  if (!this.state.worker) {
    throw new Error('BDD worker not booted');
  }
  const removed = await this.state.worker.matchmaking.removePlayer(address, true);
  this.state.graceState = { address, disconnected: removed, expired: false };
});

/** Player reconnects to the queue after disconnect. */
When(
  /^"([^"]+)" se reconecta a "([^"]+)" instant$/,
  async function (this: BDDWorld, addr: string, tierName: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const result = await this.state.worker.matchmaking.addPlayer(address, tierId, undefined);
    this.state.graceState.address = address;
    this.state.graceState.expired = false;
    if (result.success) {
      this.state.wsMessages.push({
        type: 'queue:reconnected',
        payload: { address, tier: tierId, position: result.position },
      });
    } else {
      this.state.lastErrorCode = result.errorCode;
    }
  },
);

/** Player reconnects with a specific gameType. */
When(
  /^"([^"]+)" se reconecta a "([^"]+)" (Pong|Dice|Chess|CoinFlip|HigherLower)$/,
  async function (this: BDDWorld, addr: string, tierName: string, gameTypeStr: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const gameType = resolveGameType(gameTypeStr);
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const result = await this.state.worker.matchmaking.addPlayer(address, tierId, gameType);
    this.state.graceState.address = address;
    this.state.graceState.expired = false;
    if (result.success) {
      this.state.wsMessages.push({
        type: 'queue:reconnected',
        payload: { address, tier: tierId, position: result.position, gameType },
      });
    } else {
      this.state.lastErrorCode = result.errorCode;
    }
  },
);

/** Player reconnects within the grace period. */
When(
  /^el jugador "([^"]+)" se reconecta dentro del grace period$/,
  async function (this: BDDWorld, addr: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    const tierId = this.state.tier ?? 1;
    const result = await this.state.worker.matchmaking.addPlayer(address, tierId, undefined);
    this.state.inQueue = result.success;
    this.state.wsMessages.push({
      type: 'queue:joined',
      payload: {
        address,
        gameType: undefined,
        tier: tierId,
        position: result.success ? result.position : 0,
      },
    });
  },
);
/** Player reconnects (generic — used after grace expired or within). */
When(/^el jugador "([^"]+)" se reconecta$/, async function (this: BDDWorld, addr: string) {
  if (!this.state.worker) {
    throw new Error('BDD worker not booted');
  }
  const padded = addr.padEnd(42, '0');
  const address = padded.toLowerCase() as `0x${string}`;
  const tierId = this.state.tier ?? 1;
  const result = await this.state.worker.matchmaking.addPlayer(address, tierId, undefined);
  this.state.inQueue = result.success;
  this.state.wsMessages.push({
    type: 'queue:joined',
    payload: {
      address,
      gameType: undefined,
      tier: tierId,
      position: result.success ? result.position : 0,
    },
  });
});

/** Player reconnects and worker detects pending match (matchmaking in progress). */
When(
  /^el jugador "([^"]+)" se reconecta detectando match$/,
  async function (this: BDDWorld, addr: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;

    // Check if player has an active duel (matched but not yet confirmed on-chain)
    const inDuel = await this.state.worker.matchmaking.isInDuel(address);
    if (inDuel) {
      const partner = await this.state.worker.matchmaking.getDuelPartner(address);
      // Notify the reconnecting player about the pending match
      this.state.wsMessages.push({
        type: 'match:pending',
        payload: { address, partner },
      });
    }
  },
);

/** Player joins with a different wallet address. */
When(
  /^el jugador se une con una wallet diferente "([^"]+)"$/,
  async function (this: BDDWorld, newAddr: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const padded = newAddr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    const tierId = this.state.tier ?? 1;
    const result = await this.state.worker.matchmaking.addPlayer(address, tierId, undefined);
    this.state.inQueue = result.success;
    this.state.wsMessages.push({
      type: 'queue:joined',
      payload: {
        address,
        gameType: undefined,
        tier: tierId,
        position: result.success ? result.position : 0,
      },
    });
  },
);
/** Then a specific player is in the queue. */
Then(/^el jugador "([^"]+)" esta en la cola$/, async function (this: BDDWorld, addr: string) {
  if (!this.state.worker) {
    throw new Error('BDD worker not booted');
  }
  const padded = addr.padEnd(42, '0');
  const address = padded.toLowerCase() as `0x${string}`;
  const isInQueue = await this.state.worker.matchmaking.isInQueue(address);
  if (!isInQueue) {
    throw new Error(`Expected ${address} to be in queue but isInQueue=false`);
  }
});

/** Then a specific player is in the grace period. */
Then(/^"([^"]+)" esta en grace period$/, async function (this: BDDWorld, addr: string) {
  const padded = addr.padEnd(42, '0');
  const address = padded.toLowerCase() as `0x${string}`;
  if (!this.state.worker) {
    throw new Error('BDD worker not booted');
  }
  const inGrace = await this.state.worker.matchmaking.isInGracePeriod(address);
  if (!inGrace) {
    throw new Error(`Expected ${address} in grace period`);
  }
});

/** Then a specific player is in the grace period (alternative: "el jugador X esta en grace period"). */
Then(/^el jugador "([^"]+)" esta en grace period$/, async function (this: BDDWorld, addr: string) {
  const padded = addr.padEnd(42, '0');
  const address = padded.toLowerCase() as `0x${string}`;
  if (!this.state.worker) {
    throw new Error('BDD worker not booted');
  }
  const inGrace = await this.state.worker.matchmaking.isInGracePeriod(address);
  if (!inGrace) {
    throw new Error(`Expected ${address} in grace period`);
  }
});

/** Then a specific player is NOT in the grace period. */
Then(/^"([^"]+)" no esta en grace period$/, async function (this: BDDWorld, addr: string) {
  const padded = addr.padEnd(42, '0');
  const address = padded.toLowerCase() as `0x${string}`;
  if (!this.state.worker) {
    throw new Error('BDD worker not booted');
  }
  const inGrace = await this.state.worker.matchmaking.isInGracePeriod(address);
  if (inGrace) {
    throw new Error(`Expected ${address} NOT in grace period`);
  }
});

// ─╯╯ Additional C3 reconnect steps ─╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯╯

/** Two players were matched (calls tryMatch to pair them). */
When(
  /^los jugadores "([^"]+)" y "([^"]+)" fueron emparejados$/,
  async function (this: BDDWorld, _addr1: string, _addr2: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const tierId = this.state.tier ?? 1;
    const match = await this.state.worker.matchmaking.tryMatch(tierId, undefined);
    if (!match) {
      throw new Error('tryMatch returned null — not enough players in queue to match');
    }
    this.state.match = match;
    this.state.matchHistory.push({
      player1: match.player1,
      player2: match.player2,
      tierId: match.tierId,
      gameType: match.gameType,
      crossTier: false,
    });
  },
);
/** Then a player has an active duel (calls isInDuel). */
Given(
  /^el jugador "([^"]+)" tiene un duelo activo$/,
  async function (this: BDDWorld, addr: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    const inDuel = await this.state.worker.matchmaking.isInDuel(address);
    if (!inDuel) {
      throw new Error(`Expected ${address} to have an active duel but isInDuel=false`);
    }
  },
);

/**
 * Set up a WebSocket connection with decorrelated jitter backoff.
 *
 * Uses the backoffDelay helper (deterministic with fixed rng seed).
 */
Given(/^una conexion WS con estrategia de backoff decorrelated jitter$/, function () {
  // Use a fixed RNG for deterministic backoff values in tests.
  // decorrelated jitter: delay = min(max, randomBetween(base, prev*3))
  // With fixed r=1.0 this yields: base, base*3, base*9, ... until cap
  const fixedRng = () => 1.0;
  this.state.wsBackoff = {
    attempt: 0,
    baseDelayMs: 2_000,
    maxDelayMs: 20_000,
    fixedRng,
  };
});

/** Connection fails at the given attempt number (1-indexed). */
When(/^la conexion falla en el intento (\d+)$/, function (this: BDDWorld, attemptStr: string) {
  const attempt = parseInt(attemptStr, 10);
  if (!this.state.wsBackoff) {
    throw new Error(
      'No backoff state setup — run "una conexion WS con estrategia de backoff decorrelated jitter" first',
    );
  }
  this.state.wsBackoff.attempt = attempt;

  // Call the production backoffDelay function to compute delay
  const delay = backoffDelay(attempt, (this.state.wsBackoff as any).fixedRng, {
    baseDelayMs: (this.state.wsBackoff as any).baseDelayMs,
    maxDelayMs: (this.state.wsBackoff as any).maxDelayMs,
  });
  (this.state.wsBackoff as any).lastDelayMs = delay;
});
