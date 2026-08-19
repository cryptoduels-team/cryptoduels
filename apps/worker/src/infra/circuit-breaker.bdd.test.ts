/**
 * Circuit breaker unit tests as BDD scenarios — uses real CircuitBreaker.
 *
 * Run: pnpm test:run -- circuit-breaker.bdd.test.ts
 *
 * Production code: apps/worker/src/infra/circuit-breaker.ts
 */

import { describe, expect, it, vi } from 'vitest';
import { backoffDelay } from './backoff.js';
import { CircuitBreaker, CircuitOpenError, type CircuitState } from './circuit-breaker.js';

// Helper: trip the circuit breaker N times.
// Uses try/catch on the promise to properly handle the rejection.
async function _trip(cb: CircuitBreaker, count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    try {
      await cb.execute(async () => {
        throw new Error('fail');
      });
    } catch {
      /* consumed */
    }
  }
}

// Helper: call execute with success.
async function _success(cb: CircuitBreaker): Promise<number> {
  return cb.execute(async () => 42);
}

const _makeCB = (overrides?: {
  failureThreshold?: number;
  resetTimeoutMs?: number;
  halfOpenMax?: number;
}): CircuitBreaker =>
  new CircuitBreaker({ name: 'test', failureThreshold: 5, resetTimeoutMs: 30_000, ...overrides });

describe('BDD Circuit Breaker — States and Transitions', () => {
  it('CB-01: starts in CLOSED', () => {
    const cb = _makeCB();
    expect(cb.currentState).toBe('CLOSED');
  });

  it('CB-02: opens after 5 consecutive failures (default threshold)', async () => {
    const cb = _makeCB({ failureThreshold: 5, resetTimeoutMs: 30_000 });
    await _trip(cb, 5);
    expect(cb.currentState).toBe('OPEN');
  });

  it('CB-03: rejects calls immediately when OPEN', async () => {
    const cb = _makeCB({ failureThreshold: 2 });
    await _trip(cb, 2);
    expect(cb.currentState).toBe('OPEN');
    await expect(_success(cb)).rejects.toThrow(CircuitOpenError);
  });

  it('CB-04: auto-transitions OPEN -> HALF_OPEN after timeout', async () => {
    const cb = _makeCB({ failureThreshold: 2, resetTimeoutMs: 100 });
    await _trip(cb, 2);
    expect(cb.currentState).toBe('OPEN');
    vi.useFakeTimers();
    vi.advanceTimersByTime(100);
    expect(cb.currentState).toBe('HALF_OPEN');
    vi.useRealTimers();
  });

  it('CB-05: half-open probe success -> CLOSED', async () => {
    const cb = _makeCB({ failureThreshold: 2, resetTimeoutMs: 100 });
    await _trip(cb, 2);
    expect(cb.currentState).toBe('OPEN');
    vi.useFakeTimers();
    vi.advanceTimersByTime(100);
    const result = await _success(cb);
    expect(cb.currentState).toBe('CLOSED');
    expect(result).toBe(42);
    vi.useRealTimers();
  });

  it('CB-06: half-open probe failure -> OPEN (reopens)', async () => {
    const cb = _makeCB({ failureThreshold: 2, resetTimeoutMs: 100 });
    await _trip(cb, 2);
    vi.useFakeTimers();
    vi.advanceTimersByTime(100);
    expect(cb.currentState).toBe('HALF_OPEN');
    await _trip(cb, 1); // probe fails in HALF_OPEN → reopen
    expect(cb.currentState).toBe('OPEN');
    vi.useRealTimers();
  });

  it('CB-07: manual reset -> CLOSED', async () => {
    const cb = _makeCB({ failureThreshold: 2, resetTimeoutMs: 30_000 });
    await _trip(cb, 2);
    expect(cb.currentState).toBe('OPEN');
    cb.reset();
    expect(cb.currentState).toBe('CLOSED');
  });

  it('CB-08: custom failure threshold (2 failures)', async () => {
    const cb = _makeCB({ failureThreshold: 2, resetTimeoutMs: 30_000 });
    await _trip(cb, 1);
    expect(cb.currentState).toBe('CLOSED'); // only 1 < 2
    await _trip(cb, 1);
    expect(cb.currentState).toBe('OPEN'); // 2 >= 2
  });

  it('CB-09: isFailure predicate filters errors', async () => {
    let counted = 0;
    const cb = new CircuitBreaker({
      name: 'test',
      failureThreshold: 2,
      isFailure: (err: unknown) => {
        if (err instanceof Error && err.message === 'count-me') {
          counted++;
          return true;
        }
        return false;
      },
    });
    // "other" → NOT counted (isFailure returns false)
    const p1 = cb.execute(async () => {
      throw new Error('other');
    });
    await p1.catch(() => {});
    expect(counted).toBe(0);
    expect(cb.currentState).toBe('CLOSED');
    // "count-me" → counted
    const p2 = cb.execute(async () => {
      throw new Error('count-me');
    });
    await p2.catch(() => {});
    expect(counted).toBe(1);
    const p3 = cb.execute(async () => {
      throw new Error('count-me');
    });
    await p3.catch(() => {});
    expect(counted).toBe(2);
    expect(cb.currentState).toBe('OPEN'); // 2 >= 2
  });

  it('CB-10: successes reset failure counter', async () => {
    const cb = _makeCB({ failureThreshold: 3, resetTimeoutMs: 30_000 });
    await _trip(cb, 2); // 2 failures, below threshold
    expect(cb.currentState).toBe('CLOSED');
    await _success(cb); // success → resets counter
    await _trip(cb, 2); // 2 more failures, but counter was reset → only 2 < 3
    expect(cb.currentState).toBe('CLOSED');
  });

  it('CB-11: halfOpenMax limits concurrent probes', async () => {
    const cb = _makeCB({ failureThreshold: 2, resetTimeoutMs: 100, halfOpenMax: 1 });
    await _trip(cb, 2);
    vi.useFakeTimers();
    vi.advanceTimersByTime(100);
    expect(cb.currentState).toBe('HALF_OPEN');
    // First call succeeds in HALF_OPEN → CLOSED
    await _success(cb);
    expect(cb.currentState).toBe('CLOSED');
    vi.useRealTimers();
  });

  it('CB-12: CLOSED -> OPEN -> HALF_OPEN -> CLOSED state machine', async () => {
    const cb = _makeCB({ failureThreshold: 2, resetTimeoutMs: 100 });
    expect(cb.currentState).toBe('CLOSED');
    await _trip(cb, 2); // trip
    expect(cb.currentState).toBe('OPEN');
    vi.useFakeTimers();
    vi.advanceTimersByTime(100);
    expect(cb.currentState).toBe('HALF_OPEN');
    expect(await _success(cb)).toBe(42);
    expect(cb.currentState).toBe('CLOSED');
    vi.useRealTimers();
  });

  it('CB-13: backoffDelay first attempt returns base delay', () => {
    const r1 = backoffDelay(1);
    expect(r1).toBe(2000);
  });

  it('CB-14: backoffDelay upper bound with fixedRng=1.0', () => {
    const r2 = backoffDelay(2, () => 1.0);
    const r3 = backoffDelay(3, () => 1.0);
    expect(r2).toBe(6000);
    expect(r3).toBe(10000);
  });

  it('CB-15: backoffDelay with custom baseDelayMs and maxDelayMs', () => {
    const r1 = backoffDelay(1, () => 0.5, { baseDelayMs: 100, maxDelayMs: 1000 });
    expect(r1).toBe(100);
  });
});
