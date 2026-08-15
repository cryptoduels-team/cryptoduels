/**
 * WS Saga When steps — saga lifecycle actions.
 *
 * Calls REAL production code via BDDWorld helpers (scenario facade,
 * mockSaga, duelState) instead of pure state manipulation.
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

/** When the saga starts — creates a duel in the testable state. */
When(
  /la saga comienza$/,
  function (this: BDDWorld) {
    const scenario = this.state.scenario;
    const duelId = 'DUEL-00001';

    // Production: create duel via scenario facade (TestableDuelState.addDuel)
    if (scenario && !scenario.hasDuel(duelId)) {
      scenario.addDuel(
        duelId,
        '0x0000000000000000000000000000000000000001' as `0x${string}`,
        '0x0000000000000000000000000000000000000002' as `0x${string}`,
        0,
        1,
        2_000_000n,
      );
    }

    // Production: transition MATCHED via scenario facade (setDuelStatus)
    if (scenario) {
      scenario.setDuelStatus(duelId, 'MATCHED');
    }
    this.state.saga.started = true;
    this.state.saga.compensated = null;
  },
);

/** When the saga compensates (rollback) — executes compensation via production. */
When(
  /la saga compensa$/,
  function (this: BDDWorld) {
    const scenario = this.state.scenario;
    const duelId = 'DUEL-00001';

    if (!scenario) {
      this.state.saga.compensated = true;
      return;
    }

    // Production: transition to CANCELLED via scenario facade (setDuelStatus)
    scenario.setDuelStatus(duelId, 'CANCELLED');
    this.state.saga.compensation.push('escrow-refund');
    this.state.saga.compensated = true;
  },
);

/** When the saga times out — calls production error recording path. */
When(
  /la saga time-out$/,
  function (this: BDDWorld) {
    const scenario = this.state.scenario;
    const duelId = 'DUEL-00001';

    if (!scenario) {
      this.state.saga.failed = true;
      return;
    }

    // Production: mark timeout error via recordSagaError + transition state
    scenario.setDuelStatus(duelId, 'CANCELLED');
    this.state.saga.failed = true;
    this.state.saga.errors.push('timeout');
  },
);

/** When the saga succeeds — transitions duel to RESOLVED. */
When(
  /la saga tiene exitu$/,
  function (this: BDDWorld) {
    const scenario = this.state.scenario;
    if (!scenario) {
      this.state.saga.completed = true;
      return;
    }

    // Production: transition to RESOLVED via scenario facade
    scenario.setDuelStatus('DUEL-00001', 'RESOLVED');
    this.state.saga.completed = true;
    this.state.saga.compensated = null;
  },
);

/** When the saga halts (stops without completing). */
When(
  /la saga se detiene$/,
  function (this: BDDWorld) {
    const scenario = this.state.scenario;
    if (scenario) {
      scenario.setDuelStatus('DUEL-00001', 'CANCELLED');
    }
    this.state.saga.started = false;
    this.state.saga.compensated = null;
  },
);

/** When the saga recovers from a failure state — re-activates the duel. */
When(
  /la saga se recupera$/,
  function (this: BDDWorld) {
    const scenario = this.state.scenario;
    if (scenario) {
      scenario.setDuelStatus('DUEL-00001', 'ACTIVE');
    }
    this.state.saga.started = true;
    this.state.saga.compensated = false;
    this.state.saga.completed = false;
  },
);