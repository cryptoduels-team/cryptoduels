/**
 * Guard against the spread anti-pattern in object literals.
 *
 * Anti-pattern: `{ systemField, ...userInput }` — user input can override
 * system fields at runtime (bypassing TypeScript types).
 *
 * Correct: `{ ...userInput, systemFields }` — system fields always win.
 *
 * Observability: pass `onOverride` to be notified when user input attempts to
 * override a system field. The module stays a pure library — no logger
 * dependency — and callers decide how to record the event.
 */

/**
 * Merge user input with system fields, ensuring system fields always win.
 *
 * @param userInput - Untrusted data from the client
 * @param systemFields - Trusted fields set by the server
 * @param onOverride - Optional callback invoked with the keys where user input
 *   tries to override a system field (for observability).
 * @returns Merged object with system fields taking precedence
 */
export function guardAgainstSpread<T extends Record<string, unknown>>(
  userInput: T,
  systemFields: Partial<T>,
  onOverride?: (overrideKeys: readonly string[]) => void,
): T {
  const overrideKeys = Object.keys(systemFields).filter((key) => key in userInput);
  if (overrideKeys.length > 0) {
    onOverride?.(overrideKeys);
  }
  return { ...userInput, ...systemFields } as T;
}
