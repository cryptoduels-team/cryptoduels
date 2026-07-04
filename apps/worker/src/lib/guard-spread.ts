/**
 * Guard against the spread anti-pattern in object literals.
 *
 * Anti-pattern: `{ systemField, ...userInput }` — user input can override
 * system fields at runtime (bypassing TypeScript types).
 *
 * Correct: `{ ...userInput, systemField }` — system fields always win.
 */

/**
 * Merge user input with system fields, ensuring system fields always win.
 * Logs a warning if user input contains keys that would override system fields.
 *
 * @param userInput - Untrusted data from the client
 * @param systemFields - Trusted fields set by the server
 * @returns Merged object with system fields taking precedence
 */
export function guardAgainstSpread<T extends Record<string, unknown>>(
  userInput: T,
  systemFields: Partial<T>,
): T {
  const overrideKeys = Object.keys(systemFields).filter(
    (key) => key in userInput,
  );

  if (overrideKeys.length > 0) {
    console.error({
      event: 'guard_spread:override_detected',
      keys: overrideKeys,
    });
  }

  // Spread of T & Partial<T> always yields T (Partial is subset of T)
  return { ...userInput, ...systemFields } as T;
}

/**
 * Safe merge: always spreads user input first, then system fields.
 * This is the "correct order" helper — use it instead of manual spread.
 */
export function safeMerge<T extends Record<string, unknown>>(
  userInput: T,
  systemFields: Partial<T>,
): T {
  // Spread of T & Partial<T> always yields T (Partial is subset of T)
  return { ...userInput, ...systemFields } as T;
}
