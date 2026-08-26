/**
 * FundAction enum — canonical fund-action identifiers.
 *
 * Prevents callers from passing arbitrary strings as the `action` field.
 * All fund-related handlers (deposit, withdrawal, fee collect, operator tx,
 * duel creation) MUST use one of these values.
 *
 * Object.freeze() for runtime immutability — not a TS enum (no compiled
 * runtime overhead, no reverse mapping confusion).
 */

export const FundAction = Object.freeze({
  deposit: 'deposit',
  withdrawal: 'withdrawal',
  duel_creation: 'duel_creation',
  fee_collect: 'fee_collect',
  operator_tx: 'operator_tx',
} as const);

export type FundActionValue = (typeof FundAction)[keyof typeof FundAction];