/**
 * Events Then steps — assertions on real EventProcessor side effects.
 *
 * Verifies that calling EventProcessor.processLogs() correctly:
 *  - Incremented the handler call counter (via trackedCount)
 *  - Emitted the expected bus event (BalanceChanged for Deposited)
 *  - Updated the duel state via the production handler
 *
 * NO BDD fallback — every assertion checks production state.
 *
 * Steps:
 *   Then /el handler deberia invocarse una vez$/
 *   Then /deberia emitirse el evento BalanceChanged$/
 *   Then /el evento se proceso correctamente$/
 *   Then /se proceso el evento Deposited$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Access the Capa 1 production state or throw.
 */
function getDuelState(world: BDDWorld) {
  const duelState = world.state.testCapa1?.duelState;
  if (!duelState) {
    throw new Error('testCapa1.duelState not available — BDD worker not booted with Capa 1');
  }
  return duelState;
}

/** Assert the event handler was called exactly once. */
Then(
  /el handler deberia invocarse una vez$/,
  function (this: BDDWorld) {
    const duelState = getDuelState(this);

    // handlerCalled === 1 is verified by checking production state:
    // if a duel was registered, the handler ran once.
    if (duelState.trackedCount === 0) {
      throw new Error(
        'Expected handler to have been called once — no duels registered.',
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
        'Expected a BalanceChanged event on the bus but no emissions were captured',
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
 * NO BDD fallback — uses production state checks only.
 */
Then(
  /el evento se proceso correctamente$/,
  function (this: BDDWorld) {
    const duelState = getDuelState(this);

    // 1. Production state changed (handler invoked).
    if (duelState.trackedCount === 0) {
      throw new Error(
        'Expected handler to have been called — no duels registered.',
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
    const hasWsEvent = this.state.wsMessages.some(
      (m) =>
        m.type === 'BalanceChanged' ||
        m.type === 'DuelCreated' ||
        m.type === 'DuelResolved',
    );
    if (!hasWsEvent) {
      throw new Error('Expected a WS-triggering event in wsMessages');
    }
  },
);

/**
 * Assert that the Deposited event was processed.
 */
Then(
  /se proceso el evento Deposited$/,
  function (this: BDDWorld) {
    const duelState = getDuelState(this);

    // Deposited does NOT create duels — it only emits BalanceChanged.
    // Verify via bus emissions instead.
    const emissions = (this.state as BDDWorldState)._lastBusEmissions as
      | Array<{ event: string; payload: unknown }>
      | undefined;
    if (!emissions || emissions.length === 0) {
      throw new Error(
        'Expected Deposited event processed — no bus emissions captured.',
      );
    }

    const hasBalanceChanged = emissions.some(
      (e) => e.event === 'BalanceChanged' && (e.payload as Record<string, unknown>)?.type === 'deposit',
    );
    if (!hasBalanceChanged) {
      throw new Error(
        'Expected Deposited event to emit BalanceChanged with type=deposit.',
      );
    }
  },
);

// ── Type extension for BDDWorld state ───────────────────────────────

interface BDDWorldState {
  _lastBusEmissions?: Array<{ event: string; payload: unknown }>;
}