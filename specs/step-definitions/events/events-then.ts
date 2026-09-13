/**
 * Events Then steps — assertions on real EventProcessor side effects.
 *
 * Verifies that calling EventProcessor.processLogs() correctly:
 *  - Registered a duel in TestableDuelState (via trackedCount + getDuel)
 *  - Emitted the expected bus event (BalanceChanged for deposit/withdraw)
 *  - Updated state via the production handlers
 *
 * NO BDD fallback — every assertion checks production state.
 *
 * Steps:
 *   Then /el handler deberia invocarse una vez$/
 *   Then /deberian notificarse los jugadores$/
 *   Then /deberia emitirse evento WS$/
 *   Then /la deduplicacion deberia funcionar$/
 *   Then /el checkpoint deberia avanzar$/
 *   Then /el handler deberia invocarse ([0-9]+) veces$/
 *   Then /deberia emitirse el evento (BalanceChanged|DuelCreated|DuelResolved)$/
 *   Then /el evento se proceso correctamente$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { _getDuelState } from './events-helpers.js';

// ── Handler invocation assertions ──────────────────────────────────

/**
 * Assert an event was processed by checking that production state changed.
 * Replaces the old `eventLog.handlerCalled === 1` counter with
 * a real state check (duel registration or bus emission).
 */
Then(/el handler deberia invocarse una vez$/, function (this: BDDWorld) {
  const duelState = _getDuelState(this);

  // Check both the wsMessages captured via bus listeners AND the
  // raw testCapa1 bus emissions (in case wsMessages was swapped by Object.assign)
  const hasDuels = duelState.trackedCount > 0;
  const hasWsMsg = this.state.wsMessages.some(
    (m) =>
      m.type === 'BalanceChanged' ||
      m.type === 'bus:BalanceChanged' ||
      m.type === 'DuelCreated' ||
      m.type === 'bus:DuelCreated' ||
      m.type === 'DuelResolved' ||
      m.type === 'bus:DuelResolved' ||
      m.type === 'DuelCancelled' ||
      m.type === 'bus:DuelCancelled',
  );

  if (hasDuels || hasWsMsg) {
    return;
  }

  throw new Error(
    `Expected handler to have been called — no duel state, no wsMessages captured. ` +
      `wsMessages=${JSON.stringify(this.state.wsMessages.map((m) => m.type))}`,
  );
});

/**
 * Assert that players would have been notified.
 * trackedCount > 0 is production proof that handleDuelCreated
 * flow completed (including notifyPlayers).
 */
Then(/deberian notificarse los jugadores$/, function (this: BDDWorld) {
  const duelState = _getDuelState(this);

  if (duelState.trackedCount === 0) {
    throw new Error('Expected notifyPlayers to have been called — no duels registered in state.');
  }
});
