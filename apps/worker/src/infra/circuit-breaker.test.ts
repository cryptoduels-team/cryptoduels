/**
 * CircuitBreaker unit tests — state machine: CLOSED → OPEN → HALF_OPEN → CLOSED.
 *
 * Chicago school: real CircuitBreaker, no mocks except logger.
 * Uses vi.useFakeTimers() for time-dependent transitions.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CircuitBreaker, CircuitOpenError } from './circuit-breaker.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

// ── Helpers ────────────────────────────────────────────────────────────

const OK = async () => 'ok';
const FAIL = async () => {
  throw new Error('boom');
};

function makeBreaker(overrides = {}) {
  return new CircuitBreaker({
    name: 'test',
    failureThreshold: 3,
    resetTimeoutMs: 5_000,
    halfOpenMax: 2,
    ...overrides,
  });
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('CircuitBreaker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('CLOSED: success resets failures, state stays CLOSED', async () => {
    const cb = makeBreaker();

    // Accumulate some failures (but below threshold)
    await expect(cb.execute(FAIL)).rejects.toThrow('boom');
    await expect(cb.execute(FAIL)).rejects.toThrow('boom');

    // A success should reset failures
    const result = await cb.execute(OK);
    expect(result).toBe('ok');
    expect(cb.currentState).toBe('CLOSED');

    // After reset, we need failureThreshold failures again to open
    await expect(cb.execute(FAIL)).rejects.toThrow('boom');
    await expect(cb.execute(FAIL)).rejects.toThrow('boom');
    // Still CLOSED — only 2 failures, threshold is 3
    expect(cb.currentState).toBe('CLOSED');
  });

  it('CLOSED→OPEN: after failureThreshold consecutive failures', async () => {
    const cb = makeBreaker({ failureThreshold: 3 });

    await expect(cb.execute(FAIL)).rejects.toThrow();
    await expect(cb.execute(FAIL)).rejects.toThrow();
    expect(cb.currentState).toBe('CLOSED');

    await expect(cb.execute(FAIL)).rejects.toThrow();
    expect(cb.currentState).toBe('OPEN');
  });

  it('OPEN: fast-fail with CircuitOpenError (no fn called)', async () => {
    const cb = makeBreaker({ failureThreshold: 1 });

    // Trip the breaker
    await expect(cb.execute(FAIL)).rejects.toThrow();
    expect(cb.currentState).toBe('OPEN');

    const spy = vi.fn(OK);
    await expect(cb.execute(spy)).rejects.toThrow(CircuitOpenError);
    expect(spy).not.toHaveBeenCalled();
  });

  it('OPEN→HALF_OPEN: auto-transition after resetTimeoutMs', async () => {
    const cb = makeBreaker({ failureThreshold: 1, resetTimeoutMs: 5_000 });

    await expect(cb.execute(FAIL)).rejects.toThrow();
    expect(cb.currentState).toBe('OPEN');

    // Advance time past resetTimeout
    vi.advanceTimersByTime(5_000);
    expect(cb.currentState).toBe('HALF_OPEN');
  });

  it('HALF_OPEN→CLOSED: probe success closes circuit', async () => {
    const cb = makeBreaker({ failureThreshold: 1, resetTimeoutMs: 5_000 });

    // Open the breaker
    await expect(cb.execute(FAIL)).rejects.toThrow();
    vi.advanceTimersByTime(5_000);
    expect(cb.currentState).toBe('HALF_OPEN');

    // Successful probe should close it
    const result = await cb.execute(OK);
    expect(result).toBe('ok');
    expect(cb.currentState).toBe('CLOSED');
  });

  it('HALF_OPEN→OPEN: probe failure reopens', async () => {
    const cb = makeBreaker({ failureThreshold: 1, resetTimeoutMs: 5_000 });

    // Open → HALF_OPEN
    await expect(cb.execute(FAIL)).rejects.toThrow();
    vi.advanceTimersByTime(5_000);
    expect(cb.currentState).toBe('HALF_OPEN');

    // Failed probe should reopen
    await expect(cb.execute(FAIL)).rejects.toThrow('boom');
    expect(cb.currentState).toBe('OPEN');
  });

  it('HALF_OPEN: rejects when halfOpenMax reached', async () => {
    const cb = makeBreaker({
      failureThreshold: 1,
      resetTimeoutMs: 5_000,
      halfOpenMax: 1,
    });

    // Open → HALF_OPEN
    await expect(cb.execute(FAIL)).rejects.toThrow();
    vi.advanceTimersByTime(5_000);
    expect(cb.currentState).toBe('HALF_OPEN');

    // First probe uses up the slot (it will succeed and close, so we need a slow probe)
    // Use a pending promise to hold the slot open
    let resolveProbe!: () => void;
    const slowProbe = () =>
      new Promise<string>((resolve) => {
        resolveProbe = () => resolve('done');
      });

    // Start the first probe (occupies slot 1 of 1)
    const probePromise = cb.execute(slowProbe);

    // Second call should be rejected — halfOpenMax (1) reached
    const spy = vi.fn(OK);
    await expect(cb.execute(spy)).rejects.toThrow(CircuitOpenError);
    expect(spy).not.toHaveBeenCalled();

    // Clean up
    resolveProbe();
    await probePromise;
  });

  it('isFailure predicate: non-matching errors do not count', async () => {
    const cb = makeBreaker({
      failureThreshold: 1,
      isFailure: (err: unknown) => err instanceof Error && err.message === 'transient',
    });

    // This error does NOT match the predicate — should not count
    const nonTransient = async () => {
      throw new Error('permanent');
    };
    await expect(cb.execute(nonTransient)).rejects.toThrow('permanent');
    expect(cb.currentState).toBe('CLOSED');

    // This error DOES match — should trip the breaker
    const transient = async () => {
      throw new Error('transient');
    };
    await expect(cb.execute(transient)).rejects.toThrow('transient');
    expect(cb.currentState).toBe('OPEN');
  });
});
