/**
 * Circuit breaker — protects against cascading failures from unreliable dependencies.
 *
 * State machine: CLOSED → OPEN → HALF_OPEN → CLOSED
 *
 * CLOSED:    Normal operation. Failures are counted.
 *            When failures >= threshold → transition to OPEN.
 * OPEN:      All calls fail-fast with CircuitOpenError (no network call).
 *            After resetTimeout → transition to HALF_OPEN.
 * HALF_OPEN: Allow a limited number of probe calls.
 *            If probe succeeds → CLOSED. If probe fails → OPEN.
 *
 * Design: hand-rolled (no cockatiel/opossum dependency).
 * Reason: <100 lines, zero deps, fully typed, testable.
 */
import { logger } from '../logger.js';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerOptions {
  /** Name for logging. */
  readonly name: string;
  /** Number of consecutive failures before opening. Default: 5 */
  readonly failureThreshold?: number;
  /** Time in ms to wait before transitioning from OPEN to HALF_OPEN. Default: 30_000 */
  readonly resetTimeoutMs?: number;
  /** Max concurrent probe calls in HALF_OPEN state. Default: 2 */
  readonly halfOpenMax?: number;
  /** Predicate: should this error count as a failure? Default: all errors */
  readonly isFailure?: (error: unknown) => boolean;
}

export class CircuitOpenError extends Error {
  constructor(name: string) {
    super(`Circuit breaker "${name}" is OPEN — request rejected`);
    this.name = 'CircuitOpenError';
  }
}

export class CircuitBreaker {
  readonly name: string;
  private state: CircuitState = 'CLOSED';
  private failures = 0;
  private halfOpenAttempts = 0;
  private nextAttemptAt = 0;

  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly halfOpenMax: number;
  private readonly isFailure: (error: unknown) => boolean;

  constructor(options: CircuitBreakerOptions) {
    this.name = options.name;
    this.failureThreshold = options.failureThreshold ?? 5;
    this.resetTimeoutMs = options.resetTimeoutMs ?? 30_000;
    this.halfOpenMax = options.halfOpenMax ?? 2;
    this.isFailure = options.isFailure ?? (() => true);
  }

  /** Current circuit state. */
  get currentState(): CircuitState {
    // Auto-transition OPEN → HALF_OPEN when timeout expires
    if (this.state === 'OPEN' && Date.now() >= this.nextAttemptAt) {
      this.transitionTo('HALF_OPEN');
    }
    return this.state;
  }

  /** Execute a function through the circuit breaker. */
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    const state = this.currentState;

    if (state === 'OPEN') {
      throw new CircuitOpenError(this.name);
    }

    if (state === 'HALF_OPEN' && this.halfOpenAttempts >= this.halfOpenMax) {
      throw new CircuitOpenError(this.name);
    }

    if (state === 'HALF_OPEN') {
      this.halfOpenAttempts++;
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      if (this.isFailure(error)) {
        this.onFailure();
      }
      throw error;
    }
  }

  private onSuccess(): void {
    if (this.state === 'HALF_OPEN') {
      // Probe succeeded — close the circuit
      this.transitionTo('CLOSED');
    }
    this.failures = 0;
  }

  private onFailure(): void {
    this.failures++;

    if (this.state === 'HALF_OPEN') {
      // Probe failed — reopen
      this.transitionTo('OPEN');
      return;
    }

    if (this.state === 'CLOSED' && this.failures >= this.failureThreshold) {
      this.transitionTo('OPEN');
    }
  }

  private transitionTo(newState: CircuitState): void {
    const prevState = this.state;
    this.state = newState;

    if (newState === 'OPEN') {
      this.nextAttemptAt = Date.now() + this.resetTimeoutMs;
      this.halfOpenAttempts = 0;
    }

    if (newState === 'CLOSED') {
      this.failures = 0;
      this.halfOpenAttempts = 0;
    }

    if (newState === 'HALF_OPEN') {
      this.halfOpenAttempts = 0;
    }

    logger.info('circuit:transition', {
      name: this.name,
      from: prevState,
      to: newState,
      failures: this.failures,
    });
  }

  /** Force-reset the circuit to CLOSED. For testing/admin use. */
  reset(): void {
    this.transitionTo('CLOSED');
  }
}
