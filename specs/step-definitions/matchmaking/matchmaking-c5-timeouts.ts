/**
 * Matchmaking C5 — Timeout step definitions (fake timers, queue expiry).
 *
 * Covers: per-tier queue timeout lookup, player removal after timeout expiry.
 * Shared fake-timer and queue-check steps are in C1 (matchmaking-c1-queue-ops.ts).
 *
 * @module matchmaking-c5-timeouts
 */

import { Then, When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { getQueueTimeout } from '../../../apps/worker/src/matchmaking/queue-timeout.js';

/** Query the queue timeout for a specific tier. */
When(
  /se consulta timeout de "([^"]+)"$/,
  function (this: BDDWorld, tierName: string) {
    const tierId = parseInt(tierName.replace('TIER_', ''), 10);
    const timeout = getQueueTimeout(tierId);
    this.state.wsMessages.push({
      type: 'queue:timeout_query',
      payload: { tier: tierId, timeout: timeout },
    });
  },
);

// ── Then steps ──────────────────────────────────────────────────────

/** Then the timeout query returned a specific value. */
Then(
  /el timeout es (\d+) segundos$/,
  function (this: BDDWorld, expectedStr: string) {
    const expected = parseInt(expectedStr, 10);
    const lastMsg = this.state.wsMessages[this.state.wsMessages.length - 1];
    if (!lastMsg || lastMsg.type !== 'queue:timeout_query') {
      throw new Error('No timeout query message found');
    }
    const actual = (lastMsg.payload as { timeout: number }).timeout;
    if (actual !== expected) {
      throw new Error(`Expected timeout ${expected}s but got ${actual}s`);
    }
  },
);