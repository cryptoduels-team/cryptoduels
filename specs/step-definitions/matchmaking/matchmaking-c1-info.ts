/**
 * Matchmaking C1 — Queue info step definitions (C1H–C1I).
 *
 * Covers: getPlayerQueueInfo, queueDepth, getTotalWaiting, getTotalInDuel, clear.
 *
 * @module matchmaking-c1-info
 */

import { Then, When } from '@cucumber/cucumber';
import { labelToAddress } from '../../../apps/worker/tests/label-address.js';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/** When querying queue info for a player. */
When(/se consulta queueInfo de "([^"]+)"$/, async function (this: BDDWorld, addr: string) {
  const address = labelToAddress(addr) as `0x${string}`;
  const info = await this.state.worker!.matchmaking.getPlayerQueueInfo(address);
  this.state.wsMessages.push({
    type: 'queue:info',
    payload: { address: addr, info },
  });
});

/** When querying queue depth. */
When(/se consulta queueDepth de "([^"]+)"$/, async function (this: BDDWorld, tierName: string) {
  const tierId = parseInt(tierName.replace('TIER_', ''), 10);
  const depth = await this.state.worker!.matchmaking.queueDepth(tierId, undefined);
  this.state.wsMessages.push({
    type: 'queue:depth',
    payload: { tier: tierId, depth },
  });
});

/** When querying total waiting. */
When(/se consulta getTotalWaiting$/, async function (this: BDDWorld) {
  const total = await this.state.worker!.matchmaking.getTotalWaiting();
  this.state.wsMessages.push({
    type: 'queue:total_waiting',
    payload: { total },
  });
});

/** When querying total in duel. */
When(/se consulta getTotalInDuel$/, async function (this: BDDWorld) {
  const total = await this.state.worker!.matchmaking.getTotalInDuel();
  this.state.wsMessages.push({
    type: 'queue:total_induel',
    payload: { total },
  });
});
/** Then the queue is cleared (empty). */
Then(/^la cola esta vacia$/, async function (this: BDDWorld) {
  const total = await this.state.worker!.matchmaking.getTotalWaiting();
  if (total !== 0) {
    throw new Error(`Expected cleared queue but got ${total} players`);
  }
});
