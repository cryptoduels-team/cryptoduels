/**
 * `z.strictObject` — Zod 4 top-level strict object schema.
 *
 * Replaces the deprecated `z.object({...}).strict()` pattern.
 * Rejects any keys not defined in the schema.
 *
 * @see .opencode/skills/zod-4/SKILL.md §Object Schemas
 */

import { type ZodRawShape, z } from 'zod';

/**
 * Create a strict object schema that rejects unknown keys.
 *
 * @example
 * const userSchema = strictObjectSchema({
 *   name: z.string(),
 *   age: z.number(),
 * })
 * userSchema.parse({ name: 'Alice', age: 30 })     // OK
 * userSchema.parse({ name: 'Alice', extra: 1 })    // FAIL — extra key
 */
export function strictObjectSchema<T extends ZodRawShape>(shape: T) {
  return z.strictObject(shape);
}
