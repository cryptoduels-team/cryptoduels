import { z } from 'zod';

/**
 * Wrapper for `z.templateLiteral()` — composes a template literal schema
 * from alternating string literals and schema parts.
 *
 * Useful for hex addresses (`0x` + 40 hex chars), CSS values (number + unit),
 * or any patterned string.
 *
 * @example
 * const hexAddress = templateLiteral(['0x', z.string().regex(/^[0-9a-fA-F]{40}$/)]);
 */
export function templateLiteral<T extends readonly (string | ReturnType<typeof z.string>)[]>(
  parts: T,
) {
  return z.templateLiteral(parts);
}