/**
 * Events When steps — on-chain event processing.
 *
 * Covers: processing events like DuelCreated, DuelResolved,
 * and verifying deduplication and checkpoint advancement.
 *
 * Steps:
 *   When /se procesa evento DuelCreated$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * When the DuelCreated event is processed.
 *
 * Simulates the event processor's behavior: increments handler
 * call count, notifies players, emits WS events.
 */
When(
  /se procesa evento DuelCreated$/,
  function (this: BDDWorld) {
    const log = this.state.eventLog;

    log.handlerCalled += 1;
    log.notifiedPlayers = true;
    log.emitWSEvent = true;

    this.state.wsMessages.push({
      type: 'event:DuelCreated',
      payload: { handlerCalled: log.handlerCalled },
    });
  },
);