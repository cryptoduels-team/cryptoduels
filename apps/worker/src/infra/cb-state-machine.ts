/**
 * Shared circuit breaker state machine — used by effect-rpc-layer.ts (RPC-level CB).
 *
 * NOTE: effect-circuit-breaker.ts does NOT reuse this module. The two CBs occupy
 * distinct state spaces: this module uses UPPER-CASE states (CLOSED/OPEN/HALF_OPEN)
 * and no probeCount (RPC CB has no probe concept), while effect-circuit-breaker.ts
 * uses lower-case states (closed/open/half-open) with a probeCount field (saga CB
 * allows multiple concurrent probes in HALF_OPEN). Unifying them would force one
 * module to carry unused fields and compromise the atomic Ref.modify guard in
 * effect-circuit-breaker (A13). The duplication is intentional and scoped.
 *
 * @module cb-state-machine
 */
import { Effect, Ref } from 'effect';

export type CBState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CBInternalState {
  state: CBState;
  failureCount: number;
  nextAttemptAt: number;
}

export const CB_INITIAL_STATE: CBInternalState = {
  state: 'CLOSED',
  failureCount: 0,
  nextAttemptAt: 0,
};

/** Auto-transition OPEN → HALF_OPEN if cooldown elapsed. */
export function autoTransitionHalfOpen(s: CBInternalState): CBInternalState {
  if (s.state === 'OPEN' && Date.now() >= s.nextAttemptAt) {
    return { ...s, state: 'HALF_OPEN', failureCount: 0 };
  }
  return s;
}

/** Increment failure count; transition CLOSED → OPEN at threshold, HALF_OPEN → OPEN on probe failure. */
export function incrementFailureAndMaybeOpen(
  s: CBInternalState,
  threshold: number,
  resetTimeoutMs: number,
): CBInternalState {
  const afterTransition = autoTransitionHalfOpen(s);
  if (afterTransition.state === 'HALF_OPEN') {
    return { state: 'OPEN', failureCount: 0, nextAttemptAt: Date.now() + resetTimeoutMs };
  }
  const newFailures = afterTransition.failureCount + 1;
  if (afterTransition.state === 'CLOSED' && newFailures >= threshold) {
    return { state: 'OPEN', failureCount: 0, nextAttemptAt: Date.now() + resetTimeoutMs };
  }
  return { ...afterTransition, failureCount: newFailures };
}

/** Reset failure count; HALF_OPEN probe success → CLOSED. */
export function resetFailureCount(s: CBInternalState): CBInternalState {
  if (s.state === 'HALF_OPEN') return { state: 'CLOSED', failureCount: 0, nextAttemptAt: 0 };
  return { ...s, failureCount: 0 };
}

// ── Ref-based helpers (synchronous via Effect.runSync) ────────────────

export function refAutoTransition(ref: Ref.Ref<CBInternalState>): void {
  Effect.runSync(Ref.update(ref, autoTransitionHalfOpen));
}

export function refIncrementFailure(
  ref: Ref.Ref<CBInternalState>,
  threshold: number,
  resetTimeoutMs: number,
): void {
  Effect.runSync(
    Ref.update(ref, (s) => incrementFailureAndMaybeOpen(s, threshold, resetTimeoutMs)),
  );
}

export function refResetFailureCount(ref: Ref.Ref<CBInternalState>): void {
  Effect.runSync(Ref.update(ref, resetFailureCount));
}
