/**
 * Correlation ID generation using ULID.
 *
 * ULIDs are 26-character, time-sortable, collision-resistant identifiers
 * encoded in Crockford Base32.  They are the preferred format for off-chain
 * correlation IDs in CryptoDuels:
 *
 * - **Time-sortable**: string sort = time sort, ideal for DB indexes
 * - **No coordination**: each worker instance generates independently
 * - **26 chars**: shorter than UUID v4 (36), readable in logs
 *
 * Use cases:
 * - WS message correlation (request → response matching)
 * - Matchmaking queue entry tracking
 * - Operator tx dedup identifiers
 * - Any off-chain log that needs unique, sortable IDs
 *
 * @see .opencode/skills/api-patterns/SKILL.md §Unique ID Generation
 */
import { ulid } from 'ulidx';

/**
 * Generate a new ULID correlation ID.
 *
 * Example:
 * ```ts
 * const cid = generateCorrelationId()
 * // → "01HZXK3V7P8QRTG5N2M1JDWC4E"
 * ```
 */
export function generateCorrelationId(): string {
  return ulid();
}
