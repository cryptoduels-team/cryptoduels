/**
 * Shared When steps — on-chain event simulation.
 *
 * Covers: injecting a simulated on-chain event into the scenario
 * so that event-driven steps can assert behavior.
 *
 * Steps:
 *   When /llega un evento on-chain "([^"]*)"$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

let eventCounter = 0;

/** Generate a deterministic txHash. */
function makeTxHash(): string {
  return `0x${''.padEnd(64, '0')}${(++eventCounter).toString(16).padStart(2, '0')}`;
}

/**
 * When an on-chain event arrives.
 *
 * Stores the event in state.onChainEvents, emulating what the
 * event listener in the worker would receive.
 */
When(
  /llega un evento on-chain "([^"]*)"/,
  function (this: BDDWorld, eventType: string) {
    if (!eventType.trim()) {
      throw new Error('Event type must not be empty');
    }

    this.state.onChainEvents.push({
      type: eventType,
      txHash: makeTxHash(),
    });

    this.state.wsMessages.push({
      type: `chain:event_${eventType}`,
      payload: { eventType },
    });
  },
);

/** Reset the module-level event counter so test scenarios produce deterministic IDs. */
export function resetEventCounter(): void {
  eventCounter = 0;
}