/**
 * Zod error formatting utilities.
 *
 * Uses Zod 4 top-level helpers (z.treeifyError, z.prettifyError) instead of
 * deprecated error.format() / error.flatten(). Provides structured error
 * output for logging and human-readable strings for debugging.
 *
 * @see zod-4 SKILL.md §Error Handling — top-level helpers
 */

import { z } from 'zod';

/**
 * Format a ZodError into a structured tree that mirrors the schema shape.
 * Useful for logging structured validation failures.
 *
 * @example
 * ```ts
 * const result = schema.safeParse(input);
 * if (!result.success) {
 *   logger.warn('ws:invalid_message', { errors: formatZodErrorTree(result.error) });
 * }
 * ```
 */
export function formatZodErrorTree(error: z.ZodError): Record<string, unknown> {
  return z.treeifyError(error) as Record<string, unknown>;
}

/**
 * Format a ZodError into a human-readable string.
 * Useful for debugging and developer-facing output.
 *
 * @example
 * ```ts
 * const result = schema.safeParse(input);
 * if (!result.success) {
 *   console.error(formatZodErrorPretty(result.error));
 * }
 * ```
 */
export function formatZodErrorPretty(error: z.ZodError): string {
  return z.prettifyError(error);
}
