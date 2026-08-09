/**
 * Events Then steps — assertions on real EventProcessor side effects.
 *
 * Verifies that calling EventProcessor.processLogs() correctly:
 *  - Incremented the handler call counter
 *  - Emitted the expected bus event (BalanceChanged for Deposited)
 *  - Updated the duel state via the production handler
 *
 * Steps:
 *   Then /el handler deberia invocarse una vez$/
 *   Then /deberia emitirse el evento BalanceChanged$/
 *   Then /el evento se proceso correctamente$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/** Assert the event handler was called exactly once. */
Then(
  /el handler deberia invocarse una vez$/,
  function (this: BDDWorld) {
    const log = this.state.eventLog;
    if (log.handlerCalled !== 1) {
      throw new Error(
        `Expected handlerCalled === 1 but got ${log.handlerCalled}`,
      );
    }
  },
);

/**
 * Assert that the Deposited event was processed and emitted
 * a BalanceChanged event on the bus.
 */
Then(
  /deberia emitirse el evento BalanceChanged$/,
  function (this: BDDWorld) {
    const emissions = (this.state as BDDWorldState)._lastBusEmissions as
      | Array<{ event: string; payload: unknown }>
      | undefined;
    if (!emissions || emissions.length === 0) {
      throw new Error(
        'Expected a BalanceChanged event to be emitted on the bus but no emissions were captured',
      );
    }

    const balanceChanged = emissions.find((e) => e.event === 'BalanceChanged');
    if (!balanceChanged) {
      const names = emissions.map((e) => e.event).join(', ');
      throw new Error(
        `Expected BalanceChanged event but got: ${names}`,
      );
    }

    // Verify payload shape.
    const payload = balanceChanged.payload as Record<string, unknown>;
    if (payload.type !== 'deposit') {
      throw new Error(
        `Expected BalanceChanged payload.type === 'deposit' but got '${payload.type}'`,
      );
    }
  },
);

/**
 * Combined assertion: handler was called, bus event emitted,
 * and side effects are consistent.
 *
 * This is the primary Then step for event-processing scenarios.
 */
Then(
  /el evento se proceso correctamente$/,
  function (this: BDDWorld) {
    const log = this.state.eventLog;

    // 1. Handler was invoked.
    if (log.handlerCalled !== 1) {
      throw new Error(
        `Expected handlerCalled === 1 but got ${log.handlerCalled}`,
      );
    }

    // 2. Bus emitted a relevant event.
    const emissions = (this.state as BDDWorldState)._lastBusEmissions as
      | Array<{ event: string; payload: unknown }>
      | undefined;
    if (!emissions || emissions.length === 0) {
      throw new Error(
        'Expected bus emissions but none were captured — EventProcessor.processLogs() may not have run',
      );
    }

    const hasBalanceChanged = emissions.some((e) => e.event === 'BalanceChanged');
    if (!hasBalanceChanged) {
      const names = emissions.map((e) => e.event).join(', ');
      throw new Error(
        `Expected BalanceChanged in bus emissions but got: ${names}`,
      );
    }

    // 3. WS event emission was recorded.
    if (!log.emitWSEvent) {
      throw new Error('Expected emitWSEvent to be true but it was not');
    }
  },
);

/**
 * Assert that the Deposited event was processed and the handler
 * was invoked exactly once (simpler Then step for basic scenarios).
 */
Then(
  /se proceso el evento Deposited$/,
  function (this: BDDWorld) {
    const log = this.state.eventLog;
    if (log.handlerCalled !== 1) {
      throw new Error(
        `Expected handlerCalled === 1 after Deposited processing but got ${log.handlerCalled}`,
      );
    }
  },
);

// ── Type extension for BDDWorld state ────────────────────────────────

interface BDDWorldState {
  _lastBusEmissions?: Array<{ event: string; payload: unknown }>;
}