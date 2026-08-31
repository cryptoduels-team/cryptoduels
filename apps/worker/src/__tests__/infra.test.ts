/**
 * Infrastructure unit tests — circuit breaker, retry, event bus, delivery manager, metrics.
 *
 * These test the infra layer in isolation (no Redis, no viem, no WS).
 * Redis integration tests are in a separate file (requires REDIS_URL).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CircuitBreaker, CircuitOpenError } from '../infra/circuit-breaker.js';
import { TypedEventBus } from '../infra/event-bus.js';
import { InMemoryCheckpointStore } from '../infra/interfaces.js';
import { isTransientError, withRetry } from '../infra/retry.js';

// ── Circuit Breaker ───────────────────────────────────────────────────

describe('CircuitBreaker', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts in CLOSED state', () => {
    const cb = new CircuitBreaker({ name: 'test' });
    expect(cb.currentState).toBe('CLOSED');
  });

  it('opens after threshold failures', async () => {
    const cb = new CircuitBreaker({ name: 'test', failureThreshold: 2 });
    const fail = () => Promise.reject(new Error('fail'));

    await expect(cb.execute(fail)).rejects.toThrow('fail');
    await expect(cb.execute(fail)).rejects.toThrow('fail');

    // Third call should be rejected immediately (circuit open)
    await expect(cb.execute(fail)).rejects.toThrow(CircuitOpenError);
    expect(cb.currentState).toBe('OPEN');
  });

  it('resets to CLOSED on successful probe in HALF_OPEN', async () => {
    vi.useFakeTimers();
    const cb = new CircuitBreaker({
      name: 'test',
      failureThreshold: 1,
      resetTimeoutMs: 10, // very short for test
    });

    // Trip the breaker
    await expect(cb.execute(() => Promise.reject(new Error('x')))).rejects.toThrow();
    expect(cb.currentState).toBe('OPEN');

    // Wait for reset timeout
    await vi.advanceTimersByTimeAsync(20);

    // Should be HALF_OPEN now, allow probe
    const result = await cb.execute(() => Promise.resolve('ok'));
    expect(result).toBe('ok');
    expect(cb.currentState).toBe('CLOSED');
  });

  it('does not count non-failure errors', async () => {
    const isFailure = (err: unknown) => err instanceof Error && err.message === 'transient';
    const cb = new CircuitBreaker({ name: 'test', failureThreshold: 2, isFailure });

    // Business errors should not trip the breaker
    await expect(cb.execute(() => Promise.reject(new Error('business')))).rejects.toThrow();
    await expect(cb.execute(() => Promise.reject(new Error('business')))).rejects.toThrow();
    await expect(cb.execute(() => Promise.reject(new Error('business')))).rejects.toThrow();

    // Still closed — business errors don't count
    expect(cb.currentState).toBe('CLOSED');
  });
});

// ── Retry ─────────────────────────────────────────────────────────────

describe('withRetry', () => {
  it('returns on first success', async () => {
    const fn = vi.fn().mockResolvedValue('ok');
    const result = await withRetry(fn, { maxRetries: 3, action: 'test' });
    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('retries on failure and succeeds', async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error('fail1')).mockResolvedValueOnce('ok');

    const result = await withRetry(fn, {
      maxRetries: 3,
      baseDelayMs: 1,
      maxDelayMs: 5,
      action: 'test',
      shouldRetry: () => true,
    });
    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('throws after exhausting retries', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('persistent'));

    await expect(
      withRetry(fn, {
        maxRetries: 2,
        baseDelayMs: 1,
        maxDelayMs: 5,
        action: 'test',
        shouldRetry: () => true,
      }),
    ).rejects.toThrow('persistent');

    expect(fn).toHaveBeenCalledTimes(3); // 1 initial + 2 retries
  });

  it('respects shouldRetry predicate', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('non-retryable'));

    await expect(
      withRetry(fn, {
        maxRetries: 3,
        shouldRetry: () => false,
        action: 'test',
      }),
    ).rejects.toThrow('non-retryable');

    expect(fn).toHaveBeenCalledTimes(1); // No retry
  });
});

describe('isTransientError', () => {
  it('identifies network errors', () => {
    expect(isTransientError(new Error('ECONNREFUSED'))).toBe(true);
    expect(isTransientError(new Error('request timeout'))).toBe(true);
    expect(isTransientError(new Error('429 Too Many Requests'))).toBe(true);
  });

  it('rejects business errors', () => {
    expect(isTransientError(new Error('execution reverted'))).toBe(false);
    expect(isTransientError(new Error('insufficient funds'))).toBe(false);
    expect(isTransientError(new Error('nonce too low'))).toBe(false);
  });
});

// ── Event Bus ─────────────────────────────────────────────────────────

describe('TypedEventBus', () => {
  let bus: TypedEventBus;

  beforeEach(() => {
    bus = new TypedEventBus();
  });

  it('emits and receives typed events', () => {
    const handler = vi.fn();
    bus.on('DuelResolved', handler);

    bus.emit('DuelResolved', {
      duelId: '1',
      winner: '0xaaa' as `0x${string}`,
      loser: '0xbbb' as `0x${string}`,
      prize: '1000000',
      seed: '12345',
      gameType: 0 as import('@cryptoduels/shared/src/types/duel.js').GameType,
      txHash: '0x123',
    });

    expect(handler).toHaveBeenCalledOnce();
    expect(handler.mock.calls[0][0].winner).toBe('0xaaa');
  });

  it('supports multiple subscribers', () => {
    const h1 = vi.fn();
    const h2 = vi.fn();
    bus.on('BalanceChanged', h1);
    bus.on('BalanceChanged', h2);

    bus.emit('BalanceChanged', {
      address: '0xaaa' as `0x${string}`,
      type: 'deposit',
      amount: '1000000',
      txHash: '0x123',
    });

    expect(h1).toHaveBeenCalledOnce();
    expect(h2).toHaveBeenCalledOnce();
  });

  it('returns unsubscribe function', () => {
    const handler = vi.fn();
    const unsub = bus.on('DuelCancelled', handler);

    unsub();
    bus.emit('DuelCancelled', { duelId: '1', player: '0xaaa' as `0x${string}`, txHash: '0x' });

    expect(handler).not.toHaveBeenCalled();
  });

  it('isolates subscriber errors', () => {
    const badHandler = vi.fn().mockImplementation(() => {
      throw new Error('boom');
    });
    const goodHandler = vi.fn();

    bus.on('MatchmakingUpdated', badHandler);
    bus.on('MatchmakingUpdated', goodHandler);

    // Should not throw despite bad handler
    expect(() =>
      bus.emit('MatchmakingUpdated', {
        tierId: 1,
        gameType: 0 as import('@cryptoduels/shared/src/types/duel.js').GameType,
        queueDepth: 5,
      }),
    ).not.toThrow();
  });
});

// ── Checkpoint Store ──────────────────────────────────────────────────

describe('InMemoryCheckpointStore', () => {
  it('starts at block 0', async () => {
    const store = new InMemoryCheckpointStore();
    expect(await store.getLastProcessedBlock()).toBe(0n);
  });

  it('persists and retrieves block number', async () => {
    const store = new InMemoryCheckpointStore();
    await store.setLastProcessedBlock(100n);
    expect(await store.getLastProcessedBlock()).toBe(100n);
  });

  it('only moves forward (monotonic)', async () => {
    const store = new InMemoryCheckpointStore();
    await store.setLastProcessedBlock(100n);
    await store.setLastProcessedBlock(50n); // Should be ignored
    expect(await store.getLastProcessedBlock()).toBe(100n);
  });
});
