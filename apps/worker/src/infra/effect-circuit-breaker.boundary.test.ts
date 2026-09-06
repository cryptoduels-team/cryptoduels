/**
 * effect-circuit-breaker.ts — boundary and state-transition tests.
 *
 * Targets:
 *   - ConditionalExpression line 94: onSuccess half-open → closed
 *   - EqualityOperator line 147: probeCount >= halfOpenMax
 *   - ConditionalExpression line 156: half-open state guard
 *   - ArithmeticOperator line 159: probeCount + 1
 *   - BlockStatement line 154: NoCov on CB failure path
 *   - ConditionalExpression line 80: isFailure default
 */
import { Effect } from 'effect';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CircuitOpenFailure, makeCircuitBreaker } from './effect-circuit-breaker.js';

function runSync<A>(effect: Effect.Effect<A, unknown>): A {
  return Effect.runSync(effect as never);
}

function runPromise<A>(effect: Effect.Effect<A, unknown>): Promise<A> {
  return Effect.runPromise(effect as never);
}

function tripToOpen(cb: ReturnType<typeof makeCircuitBreaker>, threshold: number) {
  for (let i = 0; i < threshold; i++) {
    runPromise(cb.run(Effect.fail(new Error('fail')))).catch(() => {});
    vi.runAllTimers();
  }
}

describe('effect-circuit-breaker — boundary behavior', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('auto-transition: advance past cooldown → HALF_OPEN', async () => {
    const cb = makeCircuitBreaker({ name: 'test', threshold: 2, cooldownMs: 1000 });
    tripToOpen(cb, 2);
    expect(runSync(cb.state)).toBe('open');
    await vi.advanceTimersByTimeAsync(1001);
    expect(runSync(cb.state)).toBe('half-open');
  });

  it('success in HALF_OPEN transitions to CLOSED (line 94)', async () => {
    const cb = makeCircuitBreaker({ name: 'test', threshold: 2, cooldownMs: 1000 });
    tripToOpen(cb, 2);
    await vi.advanceTimersByTimeAsync(1001);
    expect(runSync(cb.state)).toBe('half-open');
    runPromise(cb.run(Effect.succeed('ok')));
    expect(runSync(cb.state)).toBe('closed');
  });

  it('success in CLOSED resets failureCount (stays closed)', () => {
    const cb = makeCircuitBreaker({ name: 'test', threshold: 3, cooldownMs: 1000 });
    runPromise(cb.run(Effect.fail(new Error('fail')))).catch(() => {});
    vi.runAllTimers();
    expect(runSync(cb.state)).toBe('closed');
    runPromise(cb.run(Effect.succeed('ok')));
    expect(runSync(cb.state)).toBe('closed');
    for (let i = 0; i < 3; i++) {
      runPromise(cb.run(Effect.fail(new Error('fail')))).catch(() => {});
      vi.runAllTimers();
    }
    expect(runSync(cb.state)).toBe('open');
  });

  it('isFailure guard: non-failure error does NOT count toward threshold', () => {
    const cb = makeCircuitBreaker({
      name: 'test',
      threshold: 2,
      cooldownMs: 1000,
      isFailure: (err: unknown) => err instanceof Error && err.message.includes('rpc'),
    });
    runPromise(cb.run(Effect.fail(new Error('auth error')))).catch(() => {});
    vi.runAllTimers();
    runPromise(cb.run(Effect.fail(new Error('timeout')))).catch(() => {});
    vi.runAllTimers();
    expect(runSync(cb.state)).toBe('closed');
    runPromise(cb.run(Effect.fail(new Error('rpc failure')))).catch(() => {});
    vi.runAllTimers();
    runPromise(cb.run(Effect.fail(new Error('rpc failure')))).catch(() => {});
    vi.runAllTimers();
    expect(runSync(cb.state)).toBe('open');
  });

  it('halfOpenMax=1: probe failure reopens, next HALF_OPEN has fresh probeCount', async () => {
    const cb = makeCircuitBreaker({ name: 'test', threshold: 2, cooldownMs: 1000, halfOpenMax: 1 });
    tripToOpen(cb, 2);
    await vi.advanceTimersByTimeAsync(1001);
    expect(runSync(cb.state)).toBe('half-open');
    runPromise(cb.run(Effect.fail(new Error('fail')))).catch(() => {});
    vi.runAllTimers();
    expect(runSync(cb.state)).toBe('open');
    await vi.advanceTimersByTimeAsync(1001);
    expect(runSync(cb.state)).toBe('half-open');
    runPromise(cb.run(Effect.succeed('ok')));
    expect(runSync(cb.state)).toBe('closed');
  });

  it('reset returns to CLOSED from any state', () => {
    const cb = makeCircuitBreaker({ name: 'test', threshold: 2, cooldownMs: 1000 });
    tripToOpen(cb, 2);
    expect(runSync(cb.state)).toBe('open');
    runSync(cb.reset);
    expect(runSync(cb.state)).toBe('closed');
  });

  it('CircuitOpenFailure contains descriptive message with circuit name', async () => {
    const cb = makeCircuitBreaker({ name: 'testCB', threshold: 2, cooldownMs: 1000 });
    for (let i = 0; i < 2; i++) {
      await runPromise(cb.run(Effect.fail(new Error('fail')))).catch(() => {});
      vi.runAllTimers();
    }
    let caught: unknown;
    try {
      await runPromise(cb.run(Effect.succeed('ok')));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(CircuitOpenFailure);
    expect((caught as CircuitOpenFailure).name).toBe('testCB');
    expect((caught as CircuitOpenFailure).message).toContain('testCB');
  });
});
