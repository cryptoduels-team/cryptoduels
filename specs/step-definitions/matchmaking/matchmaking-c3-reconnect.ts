/**
 * Matchmaking C3 — Reconnection step definitions.
 *
 * Covers: disconnect with grace period, reconnect within grace,
 * inDuel gate on reconnection, and wallet-swap detection.
 *
 * Skipped scenarios (tagged @skip): time-dependent tests that
 * require vi.useFakeTimers() — covered by reconnect.test.ts.
 *
 * Reuses from C1: "el motor de matchmaking esta vacio",
 * "un jugador X se unio a Y Z", "el jugador esta en duelo activo",
 * "intento unir a X en Y Z", "el resultado tiene errorCode".
 *
 * @module matchmaking-c3-reconnect
 */

import { Then, When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

// ── Helpers ────────────────────────────────────────────────────────

/** Normalize address to 42-char checksummed format. */
function normalizeAddr(addr: string): `0x${string}` {
  return addr.padEnd(42, '0').toLowerCase() as `0x${string}`;
}

// ── Disconnect steps ───────────────────────────────────────────────

/**
 * Remove a player from queue with disconnect=true (starts 15s grace period).
 * Sets this.state.inQueue = false (player is no longer in the queue map
 * but IS in the grace period map — isInQueue still returns true).
 */
When(
  /^el jugador "([^"]+)" se desconecta$/,
  async function (this: BDDWorld, addr: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const address = normalizeAddr(addr);
    const removed = await this.state.worker.matchmaking.removePlayer(address, true);
    this.state.removeResult = removed;
    // Player is out of the queue map but in grace period.
    // isInQueue() returns true (includes grace), but we track the
    // disconnect separately for state assertions.
    this.state.inQueue = false;
  },
);

// ── Reconnect steps ────────────────────────────────────────────────

/**
 * Reconnect a player within the grace period.
 *
 * Calls addPlayer() immediately after removePlayer — the 15s grace
 * timer has not fired yet. If the player rejoins the same tier+gameType,
 * addPlayer restores them to their original FIFO position.
 *
 * Pushes queue:joined message so that position-checking Then steps
 * (from C1) can read the restored position.
 */
When(
  /^el jugador "([^"]+)" se reconecta dentro del grace period$/,
  async function (this: BDDWorld, addr: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const address = normalizeAddr(addr);
    const tierId = this.state.tier ?? 1;
    const result = await this.state.worker.matchmaking.addPlayer(address, tierId, undefined);
    this.state.inQueue = result.success;
    // Push queue:joined so C1's lastJoinPosition() helper can read it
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

/**
 * Wait for the grace period to expire (15s).
 *
 * NO-OP in BDD: Cucumber runner does not support vi.useFakeTimers().
 * Scenarios using this step are tagged @skip. Unit tests in
 * reconnect.test.ts cover this with vi.advanceTimersByTime(15_000).
 */
When(
  /^se espera a que expire el grace period$/,
  async function () {
    // Intentional no-op — see @skip tag on the scenario.
  },
);

/**
 * Reconnect a player (generic — used after grace expired or within).
 *
 * Pushes queue:joined for position tracking.
 */
When(
  /^el jugador "([^"]+)" se reconecta$/,
  async function (this: BDDWorld, addr: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const address = normalizeAddr(addr);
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

// ── Wallet-change steps ────────────────────────────────────────────

/**
 * Join the queue with a different wallet address.
 *
 * Since the address is different from the original player, the grace
 * period entry (keyed by original address) does not match. The new
 * address gets a fresh queue entry.
 *
 * Pushes queue:joined for position tracking.
 */
When(
  /^el jugador se une con una wallet diferente "([^"]+)"$/,
  async function (this: BDDWorld, newAddr: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const address = normalizeAddr(newAddr);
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

// ── Then steps ─────────────────────────────────────────────────────

/**
 * Assert that a specific address is in the grace period (disconnected but holding position).
 *
 * Calls isInGracePeriod() which checks the gracePeriod map directly.
 * Synchronous read — no timing dependency.
 */
Then(
  /^el jugador "([^"]+)" esta en grace period$/,
  async function (this: BDDWorld, addr: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const address = normalizeAddr(addr);
    const inGrace = await this.state.worker.matchmaking.isInGracePeriod(address);
    if (!inGrace) {
      throw new Error(`Expected ${address} to be in grace period but isInGracePeriod=false`);
    }
  },
);

/**
 * Assert that a specific address IS in the queue (including grace period).
 *
 * Calls isInQueue() which checks both playerQueues and gracePeriod maps.
 * Used by reconnect scenarios to verify a player is still tracked after reconnection.
 */
Then(
  /^el jugador "([^"]+)" esta en la cola$/,
  async function (this: BDDWorld, addr: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const address = normalizeAddr(addr);
    const isInQueue = await this.state.worker.matchmaking.isInQueue(address);
    if (!isInQueue) {
      throw new Error(`Expected ${address} to be in queue but isInQueue=false`);
    }
  },
);

/**
 * Assert that a player preserved their position after reconnection.
 *
 * Reads the last queue:joined message for the given address and checks position.
 * Distinct from C1's "(.+) obtiene position=(\d+)" to avoid regex collision.
 */
Then(
  /^el jugador "([^"]+)" conserva position=(\d+)$/,
  function (this: BDDWorld, addr: string, expectedPos: string) {
    const expected = parseInt(expectedPos, 10);
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase();
    // Search wsMessages backwards for the last queue:joined with this address
    for (let i = this.state.wsMessages.length - 1; i >= 0; i--) {
      const msg = this.state.wsMessages[i];
      if (msg.type !== 'queue:joined') continue;
      const payload = msg.payload as { address?: string; position?: number };
      if (payload.address === address) {
        if (payload.position !== expected) {
          throw new Error(
            `Expected position ${expected} for ${address} but got ${payload.position}`,
          );
        }
        return;
      }
    }
    throw new Error(`No queue:joined message found for ${address}`);
  },
);

/**
 * Assert that a specific address is NOT in the queue (including grace period).
 *
 * Calls isInQueue() which checks both playerQueues and gracePeriod maps.
 * Synchronous read — no timing dependency.
 */
Then(
  /^el jugador "([^"]+)" no esta en la cola$/,
  async function (this: BDDWorld, addr: string) {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted');
    }
    const address = normalizeAddr(addr);
    const isInQueue = await this.state.worker.matchmaking.isInQueue(address);
    if (isInQueue) {
      throw new Error(`Expected ${address} to NOT be in queue but isInQueue=true`);
    }
  },
);
