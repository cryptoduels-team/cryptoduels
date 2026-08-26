/**
 * Guard against the spread anti-pattern in object literals.
 *
 * Anti-pattern: `{ systemField, ...userInput }` — user input can override
 * system fields at runtime (bypassing TypeScript types).
 *
 * Correct: `{ ...userInput, systemFields }` — system fields always win.
 *
 * This is a pure library module — no logging. Callers that need observability
 * should check for override keys before calling this function.
 */

/**
 * Merge user input with system fields, ensuring system fields always win.
 *
 * @param userInput - Untrusted data from the client
 * @param systemFields - Trusted fields set by the server
 * @returns Merged object with system fields taking precedence
 */
export function guardAgainstSpread<T extends Record<string, unknown>>(
  userInput: T,
  systemFields: Partial<T>,
): T {
  return { ...userInput, ...systemFields } as T;
}