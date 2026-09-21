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
 * Additionally, `jsonWithBigInt` provides a type-marked format:
 * - Serialiser: bigint → `{ "__bigint": "42" }`
 * - Parser: `{ "__bigint": "42" }` → 42n
 *
 * Consumers: logger, WS message outbox, HTTP responses, frontend WS client.
 *
 * @see money-decimal-handling SKILL.md §bigint-replacer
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

// ── Type-marked bigint JSON (jsonWithBigInt) ───────────────────────────

const BIGINT_MARKER = '__bigint';

/**
 * Replacer for JSON.stringify that marks bigints with a type tag.
 *
 * Output shape: { "__bigint": "42" }
 * This is useful when deserialisation is strict and we need to distinguish
 * between a bigint "42" and the plain string "42".
 *
 * @param key — current property key (unused).
 * @param value — value to serialise.
 * @returns Object with bigint marker, or the original value.
 */
export function jsonWithBigIntReplacer(_key: string, value: unknown): unknown {
  if (typeof value === 'bigint') {
    return { [BIGINT_MARKER]: value.toString() };
  }
  return value;
}

/**
 * Reviver for JSON.parse that reconstructs bigints from the type marker.
 *
 * Input shape: { "__bigint": "42" }
 * Output: 42n
 *
 * @param key — current property key (unused).
 * @param value — value to revive.
 * @returns Reconstructed bigint, or the original value.
 */
export function jsonWithBigIntReviver(_key: string, value: unknown): unknown {
  if (
    value !== null &&
    typeof value === 'object' &&
    BIGINT_MARKER in value &&
    typeof (value as Record<string, unknown>)[BIGINT_MARKER] === 'string'
  ) {
    const str = (value as Record<string, unknown>)[BIGINT_MARKER] as string;
    try {
      return BigInt(str);
    } catch {
      return value;
    }
  }
  return value;
}

/**
 * JSON-serialize with bigint type markers.
 *
 * @param value — value to serialise.
 * @returns JSON string with bigint markers.
 */
export function stringifyBigInt(value: unknown): string {
  return JSON.stringify(value, jsonWithBigIntReplacer);
}

/**
 * JSON-parse with bigint type markers.
 *
 * @param text — JSON string.
 * @returns Parsed value with bigints reconstructed.
 */
export function parseBigInt(text: string): unknown {
  return JSON.parse(text, jsonWithBigIntReviver);
}
