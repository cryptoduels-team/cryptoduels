/**
 * Effect-based circuit breaker — shared implementation for F4 saga refactor.
 *
 * State machine: CLOSED → OPEN → HALF_OPEN → CLOSED
 *
 * CLOSED:    Normal operation. Failures are counted.
 *            When failures >= threshold → transition to OPEN.
 * OPEN:      All calls fail-fast with CircuitOpenFailure (no fn called).
 *            After cooldownMs → transition to HALF_OPEN.
 * HALF_OPEN: Allow probe calls up to halfOpenMax.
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
  readonly halfOpenMax?: number;
  readonly isFailure?: (error: unknown) => boolean;
}

// ── Typed errors ──────────────────────────────────────────────────────

export class CircuitOpenFailure extends Data.TaggedError('CircuitOpenFailure')<{
  readonly name: string;
  // Message is required: the saga stores err.message in ctx.error and the D4.2
  // catch-all only escalates when ctx.error is truthy — an empty message would
  // silently drop the CompensationEscalation alert when the circuit trips.
  readonly message: string;
}> {}

// ── Internal state ────────────────────────────────────────────────────

interface CBInternalState {
  readonly state: EffectCircuitState;
  readonly failureCount: number;
  readonly probeCount: number;
  readonly nextAttemptAt: number;
}

const INITIAL_STATE: CBInternalState = {
  state: 'closed',
  failureCount: 0,
  probeCount: 0,
  nextAttemptAt: 0,
};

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
  const halfOpenMax = config.halfOpenMax ?? 1;
  const isFailure = config.isFailure ?? (() => true);

  const ref = Ref.makeUnsafe<CBInternalState>(INITIAL_STATE);

  function autoTransition(s: CBInternalState): CBInternalState {
    if (s.state === 'open' && Date.now() >= s.nextAttemptAt) {
      return { state: 'half-open', failureCount: 0, probeCount: 0, nextAttemptAt: s.nextAttemptAt };
    }
    return s;
  }

  function onSuccess(): void {
    Effect.runSync(
      Ref.update(ref, (s) => {
        if (s.state === 'half-open') {
          return {
            state: 'closed' as EffectCircuitState,
            failureCount: 0,
            probeCount: 0,
            nextAttemptAt: 0,
          };
        }
        return { ...s, failureCount: 0 };
      }),
    );
  }

  function onFailure(): void {
    Effect.runSync(
      Ref.update(ref, (s) => {
        const afterTransition = autoTransition(s);
        if (afterTransition.state === 'half-open') {
          return {
            state: 'open' as EffectCircuitState,
            failureCount: 0,
            probeCount: 0,
            nextAttemptAt: Date.now() + config.cooldownMs,
          };
        }
        const newFailures = afterTransition.failureCount + 1;
        if (afterTransition.state === 'closed' && newFailures >= config.threshold) {
          return {
            state: 'open' as EffectCircuitState,
            failureCount: 0,
            probeCount: 0,
            nextAttemptAt: Date.now() + config.cooldownMs,
          };
        }
        return { ...afterTransition, failureCount: newFailures };
      }),
    );
  }

  const run: EffectCircuitBreaker['run'] = (effect) =>
    Effect.gen(function* () {
      const current = yield* Ref.get(ref);
      const afterTransition = autoTransition(current);

      if (afterTransition.state === 'open') {
        return yield* Effect.fail(
          new CircuitOpenFailure({
            name: config.name,
            message: `circuit ${config.name} open — fail-fast after ${config.threshold} consecutive failures`,
          }),
        );
      }

      if (afterTransition.state === 'half-open' && afterTransition.probeCount >= halfOpenMax) {
        return yield* Effect.fail(
          new CircuitOpenFailure({
            name: config.name,
            message: `circuit ${config.name} half-open probe limit (${halfOpenMax}) reached`,
          }),
        );
      }

      if (afterTransition.state === 'half-open') {
        yield* Ref.update(ref, (s) => ({
          ...autoTransition(s),
          probeCount: autoTransition(s).probeCount + 1,
        }));
      }

      const result = yield* effect.pipe(
        Effect.catch((error) => {
          if (isFailure(error)) {
            onFailure();
          }
          return Effect.fail(error);
        }),
      );

      onSuccess();
      return result;
    });

  const reset: EffectCircuitBreaker['reset'] = Effect.sync(() => {
    Effect.runSync(Ref.set(ref, INITIAL_STATE));
  });

  const getState: EffectCircuitBreaker['state'] = Effect.gen(function* () {
    const s = yield* Ref.get(ref);
    const afterTransition = autoTransition(s);
    return afterTransition.state;
  });

  return { run, reset, state: getState };
}
