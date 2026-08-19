/**
 * Circuit breaker — full BDD steps using real CircuitBreaker.
 *
 * Production code: apps/worker/src/infra/circuit-breaker.ts
 *
 * NOTE: Scenarios needing OPEN→HALF_OPEN timeout require fakeTimers.
 * These scenarios are tagged @fake-timers and rely on hooks.ts Before hook.
 * Other scenarios use very short timeouts to avoid fakeTimers.
 *
 * Fixing gherkin parse errors on line 40 due to empty parentheses in regex.
 */
import { Given, Then, When } from '@cucumber/cucumber';
import {
  CircuitBreaker,
  CircuitOpenError,
  type CircuitState,
} from '../../../apps/worker/src/infra/circuit-breaker.js';
import type { BDDWorld } from '../../support/bdd-world-model.js';

// ── Helpers ─────────────────────────────────────────────────────────

function _makeCB(opts: {
  failureThreshold?: number;
  resetTimeoutMs?: number;
  halfOpenMax?: number;
  isFailure?: (e: unknown) => boolean;
}): CircuitBreaker {
  return new CircuitBreaker({ name: 'test', ...opts });
}

function _trip(cb: CircuitBreaker, n: number): Promise<void>[] {
  return Array.from({ length: n }, () =>
    cb
      .execute(async () => {
        throw new Error('transient');
      })
      .catch(() => {}),
  );
}

function _success(cb: CircuitBreaker): Promise<number> {
  return cb.execute(async () => 42);
}

// ── Given steps ─────────────────────────────────────────────────────

/**
 * Given un circuit breaker con failureThreshold de <n> y resetTimeoutMs de <ms>
 */
Given(
  /un circuit breaker con failureThreshold de (\d+) y resetTimeoutMs de (\d+)/,
  function (this: BDDWorld, thresholdStr: string, timeoutStr: string) {
    const cb = _makeCB({
      failureThreshold: parseInt(thresholdStr, 10),
      resetTimeoutMs: parseInt(timeoutStr, 10),
    });
    this.state.circuitBreaker = cb;
    this.state.circuitBreakerState = 'CLOSED';
  },
);

/**
 * Given un circuit breaker en estado OPEN que abrio hace <n> segundos
 * Forces OPEN state and ensures auto-transition HAS happened (we set nextAttemptAt in the past).
 */
Given(
  /un circuit breaker en estado OPEN que abrio hace (\d+) segundos$/,
  async function (this: BDDWorld, _secondsStr: string) {
    const cb = _makeCB({ failureThreshold: 5, resetTimeoutMs: 30_000 });
    await _trip(cb, 5); // Trip to OPEN
    cb['state'] = 'OPEN';
    // Set nextAttemptAt FAR in the past so auto-transition to HALF_OPEN fires immediately
    cb['nextAttemptAt'] = Date.now() - 60_000;
    this.state.circuitBreaker = cb;
    this.state.circuitBreakerState = 'OPEN';
  },
);

/**
 * Given un circuit breaker en estado HALF_OPEN
 * Forces HALF_OPEN state by manipulating nextAttemptAt to prevent
 * auto-transition from triggering during the test.
 */
Given(/un circuit breaker en estado HALF_OPEN$/, async function (this: BDDWorld) {
  const cb = _makeCB({ failureThreshold: 2, resetTimeoutMs: 100 });
  await _trip(cb, 2); // trip to OPEN
  cb['state'] = 'HALF_OPEN';
  cb['halfOpenAttempts'] = 0;
  cb['nextAttemptAt'] = Date.now() + 60_000;
  this.state.circuitBreaker = cb;
  this.state.circuitBreakerState = 'HALF_OPEN';
});

/**
 * Given un circuit breaker con halfOpenMax de <n>
 */
Given(/un circuit breaker con halfOpenMax de (\d+)/, function (this: BDDWorld, maxStr: string) {
  const cb = _makeCB({ failureThreshold: 2, halfOpenMax: parseInt(maxStr, 10) });
  this.state.circuitBreaker = cb;
  this.state.circuitBreakerState = 'CLOSED';
});

/**
 * Given un circuit breaker con failureThreshold de <n>
 * ONLY matches when there is NO "y resetTimeoutMs de" clause.
 * The longer pattern (line 35) handles the full form.
 * Uses negative lookahead to exclude the longer form.
 */
Given(
  /un circuit breaker con failureThreshold de (\d+)(?!.*y resetTimeoutMs)/,
  function (this: BDDWorld, thresholdStr: string) {
    const cb = _makeCB({ failureThreshold: parseInt(thresholdStr, 10) });
    this.state.circuitBreaker = cb;
    this.state.circuitBreakerState = 'CLOSED';
  },
);

/**
 * Given un circuit breaker con isFailure = { solo errores transitorios }
 * NOTE: This scenario tests a custom isFailure predicate. We use a short
 * threshold for speed. Requires fakeTimers for HALF_OPEN scenarios.
 */
Given(
  /un circuit breaker con isFailure = \{ solo errores transitorios \}$/,
  function (this: BDDWorld) {
    const counted = 0;
    const cb = new CircuitBreaker({
      name: 'test',
      failureThreshold: 3,
      isFailure: (err: unknown) => err instanceof Error && err.message.includes('transient'),
    });
    (cb as any).isFailureCounter = () => counted;
    this.state.circuitBreaker = cb;
    this.state.circuitBreakerState = 'CLOSED';
  },
);
