/**
 * `z.templateLiteral` — Zod 4 template literal validation.
 *
 * Represents TS template literal types as a composed regex schema.
 * Useful for validating hex addresses, CSS units, and other string
 * patterns that follow a `${prefix}${suffix}` structure.
 *
 * @see .opencode/skills/zod-4/SKILL.md §Template Literals
 */

import { z } from 'zod';

/**
 * Create a template literal schema from parts.
 *
 * @example
 * const greeting = templateLiteralSchema(['hello, ', z.string()])
 * greeting.parse('hello, world')  // OK
 *
 * @example
 * const hex = templateLiteralSchema(['0x', z.string().regex(/^[0-9a-fA-F]{40}$/)])
 * hex.parse('0x' + 'ab'.repeat(20))  // OK
 */
export function templateLiteralSchema(parts: readonly (string | z.core.$ZodType)[]) {
  return z.templateLiteral(parts as z.core.$ZodTemplateLiteralPart[]);
}

/**
 * Validate a hex address: `0x` + 40 hex chars (Ethereum/Ronin).
 *
 * @example
 * hexAddressSchema.parse('0x' + 'ab'.repeat(20))  // OK
 * hexAddressSchema.parse('0xabc')                // FAIL — too short
 */
export const hexAddressSchema = templateLiteralSchema([
  z.literal('0x'),
  z.string().regex(/^[0-9a-fA-F]{40}$/, 'Invalid address: must be 40 hex chars'),
]);

/**
 * Validate a CSS unit string: number + unit (px, em, rem, %).
 *
 * @example
 * cssUnitSchema.parse('100px')   // OK
 * cssUnitSchema.parse('1.5rem') // OK
 * cssUnitSchema.parse('50%')    // OK
 * cssUnitSchema.parse('100')    // FAIL — missing unit
 */
export const cssUnitSchema = templateLiteralSchema([
  z.string().regex(/^\d+(\.\d+)?/, 'Must start with a number'),
  z.enum(['px', 'em', 'rem', '%']),
]);
