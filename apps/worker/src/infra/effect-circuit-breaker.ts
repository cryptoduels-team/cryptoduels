/**
 * Effect-based circuit breaker — shared implementation for F4 saga refactor.
 *
 * State machine: CLOSED → OPEN → HALF_OPEN → CLOSED
 *
 * CLOSED:    Normal operation. Failures are counted.
 *            When failures >= threshold → transition to OPEN.
 * OPEN:      All calls fail-fast with CircuitOpenFailure (no fn called).
 *            After cooldownMs → transition to HALF_OPEN.
 * HALF_OPEN: Allow one probe call.
 *            If probe succeeds → CLOSED. If probe fails → OPEN.
 *
 * Design: plain functions + Effect.Ref (no Layer/Service — ADR 0009).
 * Consumers map CircuitOpenFailure to their own typed errors (SagaCircuitOpenError, RpcCircuitOpenError).
 *
 * @module effect-circuit-breaker
 */
import { Data, Effect, Ref } from 'effect';

// ── Types ─────────────────────────────────────────────────────────────

export type EffectCircuitState = 'closed' | 'open' | 'half-open';

export interface CircuitBreakerConfig {
  readonly name: string;
  readonly threshold: number;
  readonly cooldownMs: number;
}

// ── Typed errors ──────────────────────────────────────────────────────

export class CircuitOpenFailure extends Data.TaggedError('CircuitOpenFailure')<{
  readonly name: string;
}> {}

// ── Internal state ────────────────────────────────────────────────────

interface CBInternalState {
  readonly state: EffectCircuitState;
  readonly failureCount: number;
  readonly nextAttemptAt: number;
}

// ── Public API ────────────────────────────────────────────────────────

export interface EffectCircuitBreaker {
  /** Run an Effect through the circuit breaker. Fails with CircuitOpenFailure if OPEN. */
  readonly run: <A, E, R>(
    effect: Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E | CircuitOpenFailure, R>;
  /** Force-reset the circuit to CLOSED. */
  readonly reset: Effect.Effect<void>;
  /** Read the current circuit state (auto-transitions OPEN → HALF_OPEN if cooldown elapsed). */
  readonly state: Effect.Effect<EffectCircuitState>;
}

/**
 * Create a new Effect-based circuit breaker.
 *
 * @example
 * const cb = makeCircuitBreaker({ name: 'createDuel', threshold: 3, cooldownMs: 30_000 });
 * const result = yield* cb.run(Effect.tryPromise({ try: () => doRpc(), catch: identity }));
 */
export function makeCircuitBreaker(config: CircuitBreakerConfig): EffectCircuitBreaker {
  const ref = Ref.makeUnsafe<CBInternalState>({
    state: 'closed',
    failureCount: 0,
    nextAttemptAt: 0,
  });

  // GREEN: auto-transition logic, threshold check, fail-fast, half-open probe gating
  const run: EffectCircuitBreaker['run'] = (effect) =>
    Effect.gen(function* () {
      // GREEN: read state, auto-transition OPEN→HALF_OPEN if cooldown elapsed
      // GREEN: if OPEN → yield* Effect.fail(new CircuitOpenFailure({ name: config.name }))
      // GREEN: if HALF_OPEN with probe slot available → proceed
      // GREEN: on success → reset failure count, close if was half-open
      // GREEN: on failure → increment failures, maybe open
      return yield* effect;
    });

  const reset: EffectCircuitBreaker['reset'] = Effect.sync(() => {
    // GREEN: set state to closed, failureCount to 0, nextAttemptAt to 0
  });

  const getState: EffectCircuitBreaker['state'] = Effect.gen(function* () {
    // GREEN: read ref, auto-transition OPEN→HALF_OPEN if cooldown elapsed
    const s = yield* Ref.get(ref);
    return s.state;
  });

  return { run, reset, state: getState };
}
