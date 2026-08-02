/**
 * Matchmaking C3 ÔÇö Reconnect step definitions (grace period, reconnection).
 *
 * Covers: grace period restoration on reconnect, grace period expiry,
 * ALREADY_IN_DUEL on reconnect during duel, tier change on reconnect.
 *
 * @module matchmaking-c3-reconnect
 */

import { Then, When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { resolveGameType } from './matchmaking-shared.js';

// ÔöÇÔöÇ When steps ÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇ

/** Player disconnects from the queue (enters grace period). */
When(
  /^"([^"]+)" se desconecta de la cola$/,
  async function (this: BDDWorld, addr: string) {
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const removed = await this.state.worker.matchmaking.removePlayer(address, true);
    this.state.graceState = { address, disconnected: removed, expired: false };
  },
);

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
    const result = await this.state.worker.matchmaking.addPlayer(
      address,
      tierId,
      undefined,
    );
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
    const result = await this.state.worker.matchmaking.addPlayer(
      address,
      tierId,
      gameType,
    );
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

// ÔöÇÔöÇ Then steps ÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇÔöÇ

/** Then a specific player has a specific position in the queue. */
Then(
  /^"([^"]+)" tiene position=(\d+) en la cola$/,
  function (this: BDDWorld, addr: string, expectedPos: string) {
    const expected = parseInt(expectedPos, 10);
    // Search for the most recent reconnection message for this address
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase();
    for (let i = this.state.wsMessages.length - 1; i >= 0; i--) {
      const msg = this.state.wsMessages[i];
      if (msg.type !== 'queue:reconnected' && msg.type !== 'queue:joined') continue;
      const payload = msg.payload as { address?: string; position?: number };
      if (payload.address === address || payload.address?.startsWith(addr.padStart(42, '0'))) {
        const actual = typeof payload.position === 'number' ? payload.position : undefined;
        if (actual === undefined || actual !== expected) {
          throw new Error(
            `Expected position ${expected} for ${address} but got ${actual ?? 'none'}`,
          );
        }
        return;
      }
    }
    throw new Error(`No join/reconnect message found for ${address}`);
  },
);

/** Then a specific player is in the grace period. */
Then(
  /^"([^"]+)" esta en grace period$/,
  async function (this: BDDWorld, addr: string) {
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const inGrace = await this.state.worker.matchmaking.isInGracePeriod(address);
    if (!inGrace) {
      throw new Error(`Expected ${address} in grace period`);
    }
  },
);

/** Then a specific player is NOT in the grace period. */
Then(
  /^"([^"]+)" no esta en grace period$/,
  async function (this: BDDWorld, addr: string) {
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const inGrace = await this.state.worker.matchmaking.isInGracePeriod(address);
    if (inGrace) {
      throw new Error(`Expected ${address} NOT in grace period`);
    }
  },
);
