/**
 * Matchmaking C1 — Queue info step definitions (C1H–C1I).
 *
 * Covers: getPlayerQueueInfo, queueDepth, getTotalWaiting, getTotalInDuel, clear.
 *
 * @module matchmaking-c1-info
 */

import { Then, When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/** When querying queue info for a player. */
When(
  /se consulta queueInfo de "([^"]+)"$/,
  async function (this: BDDWorld, addr: string) {
    const padded = addr.padEnd(42, '0');
    const address = padded.toLowerCase() as `0x${string}`;
    const info = await this.state.worker!.matchmaking.getPlayerQueueInfo(address);
    this.state.wsMessages.push({
      type: 'queue:info',
      payload: { address: addr, info },
    });
  },
);

/** When querying queue depth. */
When(
  /se consulta queueDepth de "([^"]+)"$/,
  async function (this: BDDWorld, tierName: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const depth = await this.state.worker!.matchmaking.queueDepth(tierId, undefined);
    this.state.wsMessages.push({
      type: 'queue:depth',
      payload: { tier: tierId, depth },
    });
  },
);

/** When querying total waiting. */
When(
  /se consulta getTotalWaiting$/,
  async function (this: BDDWorld) {
    const total = await this.state.worker!.matchmaking.getTotalWaiting();
    this.state.wsMessages.push({
      type: 'queue:total_waiting',
      payload: { total },
    });
  },
);

/** When querying total in duel. */
When(
  /se consulta getTotalInDuel$/,
  async function (this: BDDWorld) {
    const total = await this.state.worker!.matchmaking.getTotalInDuel();
    this.state.wsMessages.push({
      type: 'queue:total_induel',
      payload: { total },
    });
  },
);

// ── Then steps ─────────────────────────────────────────────────────

/** Then queueDepth is N. */
Then(
  /queueDepth es (\d+)$/,
  function (this: BDDWorld, expected: string) {
    const lastMsg = this.state.wsMessages[this.state.wsMessages.length - 1];
    if (!lastMsg || lastMsg.type !== 'queue:depth') {
      throw new Error('No queueDepth message found');
    }
    const actual = (lastMsg.payload as { depth: number }).depth;
    if (actual !== parseInt(expected, 10)) {
      throw new Error(`Expected queueDepth=${expected} but got ${actual}`);
    }
  },
);

/** Then queue info is null. */
Then(
  /queueInfo es null$/,
  function (this: BDDWorld) {
    const lastMsg = this.state.wsMessages[this.state.wsMessages.length - 1];
    if (!lastMsg || lastMsg.type !== 'queue:info') {
      throw new Error('No queueInfo message found');
    }
    const info = (lastMsg.payload as { info: unknown }).info;
    if (info !== null) {
      throw new Error(`Expected queueInfo=null but got ${JSON.stringify(info)}`);
    }
  },
);

/** Then queue info has tierId and gameType. */
Then(
  /queueInfo tiene tierId=(\d+)$/,
  function (this: BDDWorld, expectedTier: string) {
    const lastMsg = this.state.wsMessages[this.state.wsMessages.length - 1];
    if (!lastMsg || lastMsg.type !== 'queue:info') {
      throw new Error('No queueInfo message found');
    }
    const info = (lastMsg.payload as { info: { tierId: number } | null }).info;
    if (!info || info.tierId !== parseInt(expectedTier, 10)) {
      throw new Error(
        `Expected tierId=${expectedTier} but got ${JSON.stringify(info)}`,
      );
    }
  },
);

/** Then getTotalWaiting is N. */
Then(
  /getTotalWaiting es (\d+)$/,
  function (this: BDDWorld, expected: string) {
    const lastMsg = this.state.wsMessages[this.state.wsMessages.length - 1];
    if (!lastMsg || lastMsg.type !== 'queue:total_waiting') {
      throw new Error('No total_waiting message found');
    }
    const actual = (lastMsg.payload as { total: number }).total;
    if (actual !== parseInt(expected, 10)) {
      throw new Error(
        `Expected total_waiting=${expected} but got ${actual}`,
      );
    }
  },
);

/** Then getTotalInDuel is N. */
Then(
  /getTotalInDuel es (\d+)$/,
  function (this: BDDWorld, expected: string) {
    const lastMsg = this.state.wsMessages[this.state.wsMessages.length - 1];
    if (!lastMsg || lastMsg.type !== 'queue:total_induel') {
      throw new Error('No total_induel message found');
    }
    const actual = (lastMsg.payload as { total: number }).total;
    if (actual !== parseInt(expected, 10)) {
      throw new Error(
        `Expected total_in_duel=${expected} but got ${actual}`,
      );
    }
  },
);

/** Then the queue is cleared (empty). */
Then(
  /^la cola esta vacia$/,
  async function (this: BDDWorld) {
    const total = await this.state.worker!.matchmaking.getTotalWaiting();
    if (total !== 0) {
      throw new Error(`Expected cleared queue but got ${total} players`);
    }
  },
);