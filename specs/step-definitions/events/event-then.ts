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

/**
 * Event Then step definitions — delegated to events-then.ts.
 *
 * This file is kept as a stub to avoid breaking any imports.
 * All step definitions are in events-then.ts to prevent
 * ambiguous step errors (Cucumber reports duplicate patterns
 * even when registered in separate files).
 *
 * Step definitions: el handler deberia invocarse una vez,
 *   deberia emitirse el evento BalanceChanged,
 *   se proceso el evento Deposited
 *
 * @module event-then
 * @deprecated All steps moved to events-then.ts
 */