/**
 * `z.looseObject` — Zod 4 top-level loose object schema.
 *
 * Replaces the deprecated `z.object({...}).passthrough()` pattern.
 * Allows unknown keys to pass through validation.
 *
 * @see .opencode/skills/zod-4/SKILL.md §Object Schemas
 */

import { type ZodRawShape, z } from 'zod';

/**
 * Create a loose object schema that allows unknown keys.
 *
 * @example
 * const configSchema = looseObjectSchema({
 *   timeout: z.number(),
 * })
 * configSchema.parse({ timeout: 30, extra: 'field' })  // OK — extra passes through
 */
export function looseObjectSchema<T extends ZodRawShape>(shape: T) {
  return z.looseObject(shape);
}
