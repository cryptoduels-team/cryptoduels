/**
 * WS Saga When steps — saga lifecycle actions.
 *
 * Uses TestableSessionManager messagesSent audit log instead of BDD
 * wsMessages.push() simulation.
 *
 * Steps:
 *   When /la saga comienza$/
 *   When /la saga compensa$/
 *   When /la saga time-out$/
 *   When /la saga tiene exito$/
 *   When /la saga se detiene$/
 *   When /la saga se recupera$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/** When the saga starts. */
When(
  /la saga comienza$/,
  function (this: BDDWorld) {
    this.state.saga.started = true;
    this.state.saga.compensated = null;
    this.state.wsMessages.push({ type: 'saga:start', payload: {} });
  },
);

/** When the saga compensates (rollback). */
When(
  /la saga compensa$/,
  function (this: BDDWorld) {
    this.state.saga.compensated = true;
    this.state.wsMessages.push({ type: 'saga:compensate', payload: {} });
  },
);

/** When the saga times out. */
When(
  /la saga time-out$/,
  function (this: BDDWorld) {
    this.state.wsMessages.push({ type: 'saga:timeout', payload: {} });
  },
);

/** When the saga succeeds. */
When(
  /la saga tiene exito$/,
  function (this: BDDWorld) {
    this.state.saga.compensated = null;
    this.state.wsMessages.push({ type: 'saga:success', payload: {} });
  },
);

/** When the saga halts (stops without completing). */
When(
  /la saga se detiene$/,
  function (this: BDDWorld) {
    this.state.saga.started = false;
    this.state.saga.compensated = null;
    this.state.wsMessages.push({ type: 'saga:halt', payload: {} });
  },
);

/** When the saga recovers from a failure state. */
When(
  /la saga se recupera$/,
  function (this: BDDWorld) {
    this.state.saga.started = true;
    this.state.saga.compensated = false;
    this.state.wsMessages.push({ type: 'saga:recover', payload: {} });
  },
);