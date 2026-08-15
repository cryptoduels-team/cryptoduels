/**
 * Matchmaking C1 — Queue operation step definitions (C1A–C1G).
 *
 * Covers: join queue, leave queue, duplicate join, inDuel gate,
 * queue full, grace period basics.
 *
 * @module matchmaking-c1-queue-ops
 */

import { Then, When, Given } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { createBDDPlayer } from '../../../apps/worker/tests/bdd-helpers.js';
import { resolveGameType } from './matchmaking-shared.js';

// ── Then helpers ───────────────────────────────────────────────────

/** Find the join position recorded for an address (or the most recent join). */
function lastJoinPosition(world: BDDWorld, address?: string): number | undefined {
  for (let i = world.state.wsMessages.length - 1; i >= 0; i--) {
    const msg = world.state.wsMessages[i];
    if (msg.type !== 'queue:joined') continue;
    const payload = msg.payload as { address?: string; position?: number };
    if (address === undefined || payload.address === address) {
      return typeof payload.position === 'number' ? payload.position : undefined;
    }
  }
  return undefined;
}

/** Find the nth queue:joined message's position (1-based). */
function nthJoinPosition(world: BDDWorld, n: number): number | undefined {
  let count = 0;
  for (let i = 0; i < world.state.wsMessages.length; i++) {
    const msg = world.state.wsMessages[i];
    if (msg.type !== 'queue:joined') continue;
    const payload = msg.payload as { position?: number };
    count++;
    if (count === n) return typeof payload.position === 'number' ? payload.position : undefined;
  }
  return undefined;
}

// ── Steps ──────────────────────────────────────────────────────────

/** Given a player joined (address-only pattern). */
Given(
  /^"([^"]+)" se unio a "([^"]+)" instant$/,
  async function (this: BDDWorld, addr: string, tierName: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const result = await this.state.worker.matchmaking.addPlayer(address, tierId, undefined);
    this.state.inQueue = result.success;
    this.state.wsMessages.push({
      type: 'queue:joined',
      payload: { address, gameType: undefined, tier: tierId, position: result.success ? result.position : 0 },
    });
  },
);

// ── When steps ─────────────────────────────────────────────────────

/** Given the matchmaking engine is empty (reset). */
Given(
  /el motor de matchmaking esta vacio$/,
  async function (this: BDDWorld) {
    if (this.state.worker) {
      await this.state.worker.matchmaking.clear();
    }
    // Reset C2 state used by scenarios that need player-specific setup
    this.state.tier = 1;
    this.state.gameType = undefined;
    this.state.lastErrorCode = null;
    this.state.inQueue = false;
  },
);

/** Given multiple players already joined a queue (C2 pattern). */
Given(
  /(\d+) jugadores "([^"]+)" y "([^"]+)" se unieron a "([^"]+)" instant$/,
  async function (this: BDDWorld, countStr: string, addr1: string, addr2: string, tierName: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const count = parseInt(countStr, 10);
    // Join both players to the queue
    const padded1 = addr1.padEnd(42, '0');
    const addr1p = padded1.toLowerCase() as `0x${string}`;
    await this.state.worker.matchmaking.addPlayer(addr1p, tierId, undefined);
    const padded2 = addr2.padEnd(42, '0');
    const addr2p = padded2.toLowerCase() as `0x${string}`;
    await this.state.worker.matchmaking.addPlayer(addr2p, tierId, undefined);
  },
);

/** Given: fake timeout elapsed — no-op in BDD (see unit tests for timing). */
Given(
  /se espera a que pase \d+ segundos sin match$/,
  function (this: BDDWorld) {
    // Fake-timer step — in BDD the timeout is treated as elapsed.
    // The next step will call tryMatchTiered which should see expired
    // wait time and fall back to cross-tier matching.
  },
);

/** Given a player joined the queue (pre-condition, no assertion). */
Given(
  /un jugador "([^"]+)" se unio a "([^"]+)" ([A-Za-z]*)$/,
  async function (this: BDDWorld, addr: string, tierName: string, gameTypeStr: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const gameType = resolveGameType(gameTypeStr);
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    const result = await this.state.worker!.matchmaking.addPlayer(
      address,
      tierId,
      gameType,
    );
    this.state.inQueue = result.success;
    this.state.tier = tierId;
    this.state.gameType = gameType;
    this.state.wsMessages.push({
      type: 'queue:joined',
      payload: { address, gameType, tier: tierId, position: result.success ? result.position : 0 },
    });
    if (result.success) {
      this.state.player1 = createBDDPlayer(addr, tierName, gameType ?? 0);
    }
  },
);

/** Given multiple players already in a queue (bulk setup). */
Given(
  /(\d+) jugadores ya en cola "([^"]+)" instant: .+$/,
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

/** Given N players in queue by name (C2 scenario pattern). */
Given(
  /(\d+) jugadores en cola "([^"]+)" instant: .+$/,
  async function (this: BDDWorld, countStr: string, tierName: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const count = parseInt(countStr, 10);
    for (let i = 0; i < count; i++) {
      const name = (i + 1).toString().padStart(40, '0');
      const address = `0x${name}` as `0x${string}`;
      await this.state.worker.matchmaking.addPlayer(address, tierId, undefined);
    }
  },
);

/** When a player joins with a specific tier name. */
When(
  /un jugador se une a "([^"]+)" instant$/,
  async function (this: BDDWorld, tierName: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const player = createBDDPlayer('0xjoin', tierName, 0);
    const result = await this.state.worker!.matchmaking.addPlayer(
      player.address,
      tierId,
      undefined,
    );
    this.state.player1 = player;
    this.state.tier = tierId;
    this.state.gameType = undefined;
    this.state.inQueue = result.success;
    this.state.wsMessages.push({
      type: 'queue:joined',
      payload: { address: player.address, gameType: undefined, tier: tierId, position: result.success ? result.position : 0 },
    });
  },
);

/** When a player joins with a specific gameType. */
When(
  /un jugador se une a "([^"]+)" con gameType ([A-Za-z]+)$/,
  async function (this: BDDWorld, tierName: string, gameTypeStr: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const gameType = resolveGameType(gameTypeStr) ?? 0;
    const player = createBDDPlayer('0xjoin', tierName, gameType);
    const result = await this.state.worker!.matchmaking.addPlayer(
      player.address,
      tierId,
      gameType,
    );
    this.state.player1 = player;
    this.state.tier = tierId;
    this.state.gameType = gameType;
    this.state.inQueue = result.success;
    this.state.wsMessages.push({
      type: 'queue:joined',
      payload: { address: player.address, gameType, tier: tierId, position: result.success ? result.position : 0 },
    });
  },
);

/** When a second player joins a specific tier. */
When(
  /otro jugador se une a "([^"]+)" ([A-Za-z]*)$/,
  async function (this: BDDWorld, tierName: string, gameTypeStr: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const gameType = resolveGameType(gameTypeStr);
    const player = createBDDPlayer('0xsecond', tierName, gameType ?? 0);
    const result = await this.state.worker!.matchmaking.addPlayer(
      player.address,
      tierId,
      gameType,
    );
    this.state.player2 = player;
    this.state.inQueue = result.success;
    this.state.wsMessages.push({
      type: 'queue:joined',
      payload: { address: player.address, gameType, tier: tierId, position: result.success ? result.position : 0 },
    });
  },
);

/** When the queue is cleared (works as both). */
When(
  /se elimina la cola$/,
  async function (this: BDDWorld) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    await this.state.worker.matchmaking.clear();
    this.state.inQueue = false;
    this.state.wsMessages.push({ type: 'queue:cleared', payload: {} });
  },
);

/** When a specific address joins a queue. */
When(
  /"([^"]+)" se une a la cola "([^"]+)" ([A-Za-z]*)$/,
  async function (this: BDDWorld, addr: string, tierName: string, gameTypeStr: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const gameType = resolveGameType(gameTypeStr);
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    const result = await this.state.worker!.matchmaking.addPlayer(
      address,
      tierId,
      gameType,
    );
    this.state.inQueue = result.success;
    this.state.wsMessages.push({
      type: 'queue:joined',
      payload: { address, gameType, tier: tierId, position: result.success ? result.position : 0 },
    });
  },
);

/** When a specific address joins with tier and gameType (no "la cola" text). */
When(
  /se une "([^"]+)" a "([^"]+)" ([A-Za-z]*)$/,
  async function (this: BDDWorld, addr: string, tierName: string, gameTypeStr: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const gameType = resolveGameType(gameTypeStr);
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    const result = await this.state.worker!.matchmaking.addPlayer(
      address,
      tierId,
      gameType,
    );
    this.state.inQueue = result.success;
    this.state.wsMessages.push({
      type: 'queue:joined',
      payload: { address, gameType, tier: tierId, position: result.success ? result.position : 0 },
    });
  },
);

/** When a named player (P1, P4, etc.) joins a queue. */
When(
  /([^"]+) se une a la cola "([^"]+)" ([A-Za-z]*)$/,
  async function (this: BDDWorld, _playerName: string, tierName: string, gameTypeStr: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const gameType = resolveGameType(gameTypeStr);
    const hexAddr = '0x' + _playerName.replace(/[^a-zA-Z0-9]/g, '').padEnd(40, '0');
    const result = await this.state.worker!.matchmaking.addPlayer(
      hexAddr as `0x${string}`,
      tierId,
      gameType,
    );
    this.state.inQueue = result.success;
    this.state.wsMessages.push({
      type: 'queue:joined',
      payload: { address: hexAddr, gameType, tier: tierId, position: result.success ? result.position : 0 },
    });
  },
);

/** When checking if a player is in queue. */
When(
  /se verifica que "([^"]+)" esta(en)? la cola$/,
  async function (this: BDDWorld, addr: string, _en: string) {
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    this.state.inQueue = await this.state.worker!.matchmaking.isInQueue(address);
  },
);

/** When a specific player leaves the queue voluntarily. */
When(
  /se remueve el jugador voluntariamente$/,
  async function (this: BDDWorld) {
    if (!this.state.player1 || !this.state.worker) {
      throw new Error('No player1 or worker');
    }
    const removed = await this.state.worker.matchmaking.removePlayer(
      this.state.player1.address,
      false,
    );
    this.state.removeResult = removed;
    this.state.inQueue = !removed;
  },
);

/** When attempting to join a queue already occupied. */
When(
  /se verifica que "([^"]+)" esta en cola "([^"]+)"$/,
  async function (this: BDDWorld, addr: string, _tierName: string) {
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    this.state.inQueue = await this.state.worker!.matchmaking.isInQueue(address);
  },
);

/** When a player is removed from queue (disconnect). */
When(
  /se remueve el jugador de la cola$/,
  async function (this: BDDWorld) {
    if (!this.state.player1) return;
    await this.state.worker!.matchmaking.removePlayer(this.state.player1.address, true);
    this.state.inQueue = false;
  },
);

// ── Then steps ─────────────────────────────────────────────────────

/** Then the player has a specific position in the queue. */
Then(
  /el jugador tiene position=(\d+) en la cola$/,
  function (this: BDDWorld, expectedPos: string) {
    const expected = parseInt(expectedPos, 10);
    const address = this.state.player1?.address;
    const actual = lastJoinPosition(this, address);
    if (actual === undefined || actual !== expected) {
      throw new Error(`Expected position ${expected} for ${address ?? 'unknown'} but got ${actual ?? 'none'}`);
    }
  },
);

/** Then the player has position=N (generic). */
Then(
  /el jugador tiene position=(\d+)$/,
  function (this: BDDWorld, expectedPos: string) {
    const expected = parseInt(expectedPos, 10);
    const address = this.state.player1?.address;
    const actual = lastJoinPosition(this, address);
    if (actual === undefined || actual !== expected) {
      throw new Error(`Expected position ${expected} for ${address ?? 'unknown'} but got ${actual ?? 'none'}`);
    }
  },
);

/** Then another player has position=N. */
Then(
  /el segundo jugador tiene position=(\d+)$/,
  function (this: BDDWorld, expectedPos: string) {
    const expected = parseInt(expectedPos, 10);
    const actual = nthJoinPosition(this, 2);
    if (actual === undefined || actual !== expected) {
      throw new Error(`Expected position ${expected} for second player but got ${actual ?? 'none'}`);
    }
  },
);

/** Then the result is success=true with position=N. */
Then(
  /el resultado es success=true con position=(\d+)$/,
  function (this: BDDWorld, expectedPos: string) {
    const expected = parseInt(expectedPos, 10);
    const actual = lastJoinPosition(this);
    if (actual === undefined || actual !== expected) {
      throw new Error(`Expected position ${expected} for most recent join but got ${actual ?? 'none'}`);
    }
  },
);

/** Then the player has position=N (named player: "0xccc" or P4). */
Then(
  /(.+) obtiene position=(\d+)$/,
  async function (this: BDDWorld, playerName: string, expectedPos: string) {
    const expected = parseInt(expectedPos, 10);
    let address: string;
    if (playerName.startsWith('"') && playerName.endsWith('"')) {
      // Quoted hex address pattern: "0xccc" → padded to 42 chars
      const raw = playerName.slice(1, -1);
      address = raw.padEnd(42, '0').toLowerCase();
    } else {
      // Named player pattern (P4) — same hexAddr derivation as the join step
      address = '0x' + playerName.replace(/[^a-zA-Z0-9]/g, '').padEnd(40, '0');
    }
    const actual = lastJoinPosition(this, address);
    if (actual === undefined || actual !== expected) {
      throw new Error(
        `Expected position ${expected} for ${address} but got ${actual ?? 'none'}`,
      );
    }
  },
);

// ── Shared steps (used by C2-C5 scenarios) ─────────────────────────

/** Then a named address is not in the queue. */
Then(
  /^"([^"]+)" no esta en la cola$/,
  async function (this: BDDWorld, addr: string) {
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const inQueue = await this.state.worker.matchmaking.isInQueue(address);
    if (inQueue) {
      throw new Error(`Expected ${address} NOT in queue but isInQueue returned true`);
    }
  },
);

/** Then a named address is still in the queue. */
Then(
  /^"([^"]+)" sigue en la cola$/,
  async function (this: BDDWorld, addr: string) {
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const inQueue = await this.state.worker.matchmaking.isInQueue(address);
    if (!inQueue) {
      throw new Error(`Expected ${address} in queue but isInQueue returned false`);
    }
  },
);
