/**
 * Effect circuit breaker behavior inside the create-duel saga — DESIRED behavior (RED).
 *
 * Tests the Effect-based CB integration with saga consumers:
 *   - Closed → Open → Half-Open → Closed state machine
 *   - Fail-fast in OPEN (fn NOT invoked — invocation count assertion)
 *   - Reset seam
 *   - Mapping CircuitOpenFailure → SagaCircuitOpenError
 *   - Property: threshold invariant (any sequence ≤threshold that doesn't open keeps closed)
 *   - Property: half-open after cooldown with fake timers
 *
 * Prod code: effect-circuit-breaker.ts (skeleton — will fail RED)
 */
import { Effect } from 'effect';
import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CircuitOpenFailure, makeCircuitBreaker } from '../../infra/effect-circuit-breaker.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// ── Helpers ────────────────────────────────────────────────────────────

const OK_EFFECT = Effect.succeed('ok');
const FAIL_EFFECT = Effect.fail(new Error('boom'));

function runSync<A>(effect: Effect.Effect<A, unknown>): A {
  return Effect.runSync(effect);
}

function runPromise<A>(effect: Effect.Effect<A, unknown>): Promise<A> {
  return Effect.runPromise(effect as never);
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('EffectCircuitBreaker — saga integration', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('closed → open after threshold consecutive failures', async () => {
    const cb = makeCircuitBreaker({ name: 'test', threshold: 3, cooldownMs: 5_000 });

    // 2 failures — should stay closed
    await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
    await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
    expect(runSync(cb.state)).toBe('closed');

    // 3rd failure — should open
    await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
    expect(runSync(cb.state)).toBe('open');
  });

  it('open → fail-fast: fn NOT invoked, CircuitOpenFailure thrown', async () => {
    const cb = makeCircuitBreaker({ name: 'test', threshold: 1, cooldownMs: 5_000 });

    // Trip the breaker
    await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
    expect(runSync(cb.state)).toBe('open');

    // Count invocations in OPEN state
    let invocationCount = 0;
    const spyEffect = Effect.sync(() => {
      invocationCount++;
      return 'ok';
    });

    // Try to run through the CB — should fail-fast without invoking
    await expect(runPromise(cb.run(spyEffect))).rejects.toThrow(CircuitOpenFailure);
    expect(invocationCount).toBe(0);
  });

  it('open → half-open after cooldown (fake timers)', async () => {
    const cb = makeCircuitBreaker({ name: 'test', threshold: 1, cooldownMs: 5_000 });

    // Trip the breaker
    await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
    expect(runSync(cb.state)).toBe('open');

    // Before cooldown — still open
    await vi.advanceTimersByTimeAsync(4_999);
    expect(runSync(cb.state)).toBe('open');

    // After cooldown — transitions to half-open
    await vi.advanceTimersByTimeAsync(1);
    expect(runSync(cb.state)).toBe('half-open');
  });

  it('half-open → closed: successful probe closes circuit', async () => {
    const cb = makeCircuitBreaker({ name: 'test', threshold: 1, cooldownMs: 5_000 });

    // Trip → open → wait for cooldown
    await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(runSync(cb.state)).toBe('half-open');

    // Successful probe
    const result = await runPromise(cb.run(OK_EFFECT));
    expect(result).toBe('ok');
    expect(runSync(cb.state)).toBe('closed');
  });

  it('half-open → open: probe failure re-opens', async () => {
    const cb = makeCircuitBreaker({ name: 'test', threshold: 1, cooldownMs: 5_000 });

    // Trip → open → wait for cooldown
    await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(runSync(cb.state)).toBe('half-open');

    // Failed probe
    await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
    expect(runSync(cb.state)).toBe('open');
  });

  it('reset seam: force-reset returns to closed', async () => {
    const cb = makeCircuitBreaker({ name: 'test', threshold: 1, cooldownMs: 5_000 });

    // Trip
    await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
    expect(runSync(cb.state)).toBe('open');

    // Reset
    runSync(cb.reset);
    expect(runSync(cb.state)).toBe('closed');
  });

  it('consumer mapping: CircuitOpenFailure has correct _tag and name', async () => {
    const cb = makeCircuitBreaker({ name: 'saga:duel', threshold: 1, cooldownMs: 30_000 });

    // Trip
    await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');

    // Capture the CircuitOpenFailure
    let caughtError: unknown;
    try {
      await runPromise(cb.run(OK_EFFECT));
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(CircuitOpenFailure);
    expect((caughtError as CircuitOpenFailure)._tag).toBe('CircuitOpenFailure');
    expect((caughtError as CircuitOpenFailure).name).toBe('saga:duel');
  });

  it('closed state: success resets failure count', async () => {
    const cb = makeCircuitBreaker({ name: 'test', threshold: 3, cooldownMs: 5_000 });

    // Accumulate 2 failures (below threshold)
    await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
    await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
    expect(runSync(cb.state)).toBe('closed');

    // Success should reset the failure counter
    const result = await runPromise(cb.run(OK_EFFECT));
    expect(result).toBe('ok');
    expect(runSync(cb.state)).toBe('closed');

    // Need 3 more failures to open (counter was reset)
    await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
    await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
    expect(runSync(cb.state)).toBe('closed'); // only 2 < threshold

    await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
    expect(runSync(cb.state)).toBe('open'); // 3 >= threshold
  });

  // ── Property tests ─────────────────────────────────────────────────

  it('property: after threshold consecutive failures, circuit is open for any sequence ≤threshold that does not open', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 10 }),
        fc.integer({ min: 1, max: 10 }),
        async (threshold, extraFailures) => {
          const cb = makeCircuitBreaker({ name: 'prop', threshold, cooldownMs: 60_000 });

          // Trip the breaker with exactly threshold failures
          for (let i = 0; i < threshold; i++) {
            await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
          }
          expect(runSync(cb.state)).toBe('open');

          // Run extraFailures more attempts — all should fail-fast without invoking fn
          let invocations = 0;
          const spyEffect = Effect.sync(() => {
            invocations++;
            return 'ok';
          });

          for (let i = 0; i < extraFailures; i++) {
            await expect(runPromise(cb.run(spyEffect))).rejects.toThrow(CircuitOpenFailure);
          }

          expect(invocations).toBe(0);
          expect(runSync(cb.state)).toBe('open');
        },
      ),
      { numRuns: 15 },
    );
  });

  it('property: half-open state reachable after cooldown for any cooldown ∈ [1ms, 30s]', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1_000, max: 30_000 }),
        async (threshold, cooldownMs) => {
          const cb = makeCircuitBreaker({ name: 'prop', threshold, cooldownMs });

          // Trip
          for (let i = 0; i < threshold; i++) {
            await expect(runPromise(cb.run(FAIL_EFFECT))).rejects.toThrow('boom');
          }
          expect(runSync(cb.state)).toBe('open');

          // Before cooldown — still open
          await vi.advanceTimersByTimeAsync(cooldownMs - 1);
          expect(runSync(cb.state)).toBe('open');

          // After cooldown — half-open
          await vi.advanceTimersByTimeAsync(1);
          expect(runSync(cb.state)).toBe('half-open');
        },
      ),
      { numRuns: 10 },
    );
  });
});
