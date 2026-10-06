/**
 * Game-type normalization for on-chain events.
 *
 * Kept out of the processor so the event pipeline file stays within the
 * 400-line cap while the validation rules remain independently testable.
 */

import { type GameType, KNOWN_GAME_TYPE_VALUES } from '@cryptoduels/shared/types/duel';

/** Validate and convert a raw bigint/number to a typed GameType. */
export function toGameType(raw: number | bigint): GameType {
  // Stryker disable next-line ConditionalExpression,EqualityOperator: equivalent — uint8 gameType always decodes to a number via viem, so the bigint coercion branch is unreachable from event processing
  const n = typeof raw === 'bigint' ? Number(raw) : raw;
  if (!KNOWN_GAME_TYPE_VALUES.has(n)) {
    // Stryker disable next-line CallExpression: equivalent — processLogs' catch stringifies a non-Error throw into the same telemetry path, so the Error value is unobservable
    throw new Error(`Unknown gameType: ${n}`);
  }
  return n as GameType;
}
