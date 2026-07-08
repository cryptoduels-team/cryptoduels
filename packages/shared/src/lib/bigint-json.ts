/**
 * JSON serialisation helpers for BigInt fields.
 *
 * `JSON.stringify` throws "Do not know how to serialize a BigInt" when it
 * encounters a `bigint` value. CryptoDuels routinely serialises `duelId`,
 * gas values, USDC amounts, and timestamps — all native `bigint`.
 *
 * These two helpers handle the round-trip:
 * - `bigIntReplacer` for JSON.stringify (bigint → decimal string)
 * - `bigIntReviver` for JSON.parse ("42" → 42n)
 *
 * Consumers: logger, WS message outbox, HTTP responses, frontend WS client.
 *
 * @see apps/worker/src/lib/json.ts — duplicate that exists for the worker
 *      process. This shared copy allows the frontend to import without
 *      crossing the apps/ boundary.
 */
export function bigIntReplacer(_key: string, value: unknown): unknown {
  return typeof value === 'bigint' ? value.toString() : value;
}

const BIGINT_DECIMAL = /^\d{1,78}$/;

export function bigIntReviver(_key: string, value: unknown): unknown {
  if (typeof value === 'string' && BIGINT_DECIMAL.test(value)) {
    try {
      return BigInt(value);
    } catch {
      return value;
    }
  }
  return value;
}
