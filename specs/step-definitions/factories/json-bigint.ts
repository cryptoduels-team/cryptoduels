/**
 * JSON/BigInt step factories.
 *
 * Provides safe JSON parsing that handles BigInt values
 * and type validation helpers.
 */

/**
 * Safe JSON parse that handles BigInt values encoded as strings.
 */
export function parseWithBigInt(text: string): unknown {
  return JSON.parse(text, (_key, value) => {
    if (typeof value === 'string' && /^\d{15,}$/.test(value)) {
      try {
        return BigInt(value);
      } catch {
        return value;
      }
    }
    return value;
  });
}

/**
 * Validate a payload against a simple type schema.
 */
export function assertValidPayload(
  payload: unknown,
  schema: string,
): boolean {
  switch (schema) {
    case 'string':
      return typeof payload === 'string';
    case 'number':
      return typeof payload === 'number';
    case 'bigint':
      return typeof payload === 'bigint';
    case 'object':
      return typeof payload === 'object' && payload !== null;
    case 'array':
      return Array.isArray(payload);
    case 'boolean':
      return typeof payload === 'boolean';
    default:
      throw new Error(`Unsupported schema type: "${schema}"`);
  }
}