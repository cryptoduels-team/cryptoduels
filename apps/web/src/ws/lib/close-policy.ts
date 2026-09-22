/**
 * Close-handling policy for WebSocket disconnections.
 *
 * Pure functions — zero React/instance dependencies — so they are fully
 * unit-testable in isolation. The hook composes them with its refs/state.
 */

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * Close codes that must NOT trigger a reconnect loop.
 *
 * 4002 = auth_failure — terminal (bypasses circuit evaluation entirely)
 * 4003 = not_in_duel — transient, but client shouldn't auto-rejoin
 * 4004 = anticheat violation — terminal, never loop re-auth/sign-in
 * 4008 = forbidden/banned — account-level block
 *
 * Only 4001 (not in this set) is evaluated by the auth-failure circuit breaker.
 */
export const NO_RETRY_CLOSE_CODES: ReadonlySet<number> = Object.freeze(
  new Set([4002, 4003, 4004, 4008]),
);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AuthFailureCircuit = 'closed' | 'open' | 'half-open';

/**
 * Result of evaluating auth-failure close-code semantics.
 *
 * Discriminated union:
 * - `{ stop: true }` — do NOT reconnect; caller should log + transition state.
 * - `{ stop: false }` — proceed with reconnect; caller increments attempt.
 */
export type AuthFailureResult =
  /** Circuit is open: reject reconnect within cooldown window. */
  | {
      stop: true;
      log: { action: 'ws:circuit_open'; fields: { failures: number; remainingMs: number } };
    }
  /** Circuit just opened: max failures exceeded. */
  | {
      stop: true;
      log: { action: 'ws:circuit_opened'; fields: { failures: number; openMs: number } };
    }
  /** Pass-through: non-4001 code or circuit not blocking. */
  | { stop: false; authFailures: number; halfOpen?: never }
  /** Circuit cooldown elapsed; half-open is now active. */
  | { stop: false; authFailures: number; halfOpen: true };

// ---------------------------------------------------------------------------
// Pure policy function
// ---------------------------------------------------------------------------

/**
 * Evaluate auth-failure (4001) close semantics and return the next action.
 *
 * The caller is responsible for mutating refs (`circuitRef`, `circuitOpenAtRef`,
 * `authFailuresRef`) and calling `setState` / `wsLog` based on the returned
 * result. This function does NOT mutate any external state.
 */
export function evaluateAuthFailure(input: {
  code: number;
  circuit: AuthFailureCircuit;
  circuitOpenAt: number;
  authFailures: number;
  maxAuthFailures: number;
  circuitOpenMs: number;
}): AuthFailureResult {
  // Non-4001 → always pass through.
  if (input.code !== 4001) {
    return { stop: false, authFailures: input.authFailures };
  }

  // Circuit open → check cooldown window.
  if (input.circuit === 'open') {
    const elapsed = Date.now() - input.circuitOpenAt;
    if (elapsed >= input.circuitOpenMs) {
      return { stop: false, authFailures: input.authFailures, halfOpen: true };
    }
    return {
      stop: true,
      log: {
        action: 'ws:circuit_open',
        fields: {
          failures: input.authFailures,
          remainingMs: input.circuitOpenMs - elapsed,
        },
      },
    };
  }

  // Closed or half-open: increment failures.
  const nextFailures = input.authFailures + 1;
  if (nextFailures >= input.maxAuthFailures) {
    return {
      stop: true,
      log: {
        action: 'ws:circuit_opened',
        fields: { failures: nextFailures, openMs: input.circuitOpenMs },
      },
    };
  }
  return { stop: false, authFailures: nextFailures };
}
