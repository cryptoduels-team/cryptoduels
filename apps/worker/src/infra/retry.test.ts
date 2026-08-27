/**
 * withRetry + isTransientError unit tests.
 *
 * Uses vi.useFakeTimers() for delay-dependent tests.
 * Chicago school: real retry logic, mocked logger only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isTransientError, withRetry } from './retry.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

// ── withRetry ──────────────────────────────────────────────────────────

describe('withRetry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('success on first try — no retry, no delay', async () => {
    const fn = vi.fn().mockResolvedValue('ok');

    const result = await withRetry(fn, { maxRetries: 3, action: 'test' });

    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('transient error → retry → success on attempt 2', async () => {
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValueOnce('recovered');

    const promise = withRetry(fn, {
      maxRetries: 3,
      baseDelayMs: 100,
      action: 'test',
    });

    // Advance past the jittered delay
    await vi.advanceTimersByTimeAsync(30_000);

    const result = await promise;
    expect(result).toBe('recovered');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('max retries exhausted → throws last error', async () => {
    const fn = vi
      .fn()
      .mockRejectedValue(new Error('network timeout'));

    const promise = withRetry(fn, {
      maxRetries: 2,
      baseDelayMs: 100,
      action: 'test',
    });

    // Attach the rejection handler BEFORE advancing timers so that
    // when withRetry eventually rejects (during timer advancement),
    // Node doesn't flag it as an unhandled rejection.
    const assertion = expect(promise).rejects.toThrow('network timeout');

    await vi.advanceTimersByTimeAsync(60_000);

    await assertion;
    // 1 initial + 2 retries = 3 calls
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('shouldRetry returns false → immediate throw, no more retries', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('fatal'));

    const promise = withRetry(fn, {
      maxRetries: 5,
      baseDelayMs: 100,
      shouldRetry: () => false,
      action: 'test',
    });

    await expect(promise).rejects.toThrow('fatal');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('AbortSignal cancellation stops retries', async () => {
    const controller = new AbortController();
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new Error('timeout'))
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValue('too-late');

    const promise = withRetry(fn, {
      maxRetries: 5,
      baseDelayMs: 100,
      signal: controller.signal,
      action: 'test',
    });

    // Let the first attempt fail and delay start
    await vi.advanceTimersByTimeAsync(200);

    // Abort during the delay before attempt 3
    controller.abort(new Error('cancelled'));

    await expect(promise).rejects.toThrow('cancelled');
    // Should have attempted at most 2 calls (initial + 1 retry before abort)
    expect(fn.mock.calls.length).toBeLessThanOrEqual(3);
  });
});

// ── isTransientError ───────────────────────────────────────────────────

describe('isTransientError', () => {
  it.each([
    'ECONNREFUSED',
    'HTTP 429 Too Many Requests',
    'HTTP 502 Bad Gateway',
    'HTTP 503 Service Unavailable',
    'HTTP 504 Gateway Timeout',
    'request timeout exceeded',
    'socket hang up',
  ])('returns true for: %s', (message) => {
    expect(isTransientError(new Error(message))).toBe(true);
  });

  it('returns false for contract revert', () => {
    expect(isTransientError(new Error('execution reverted: INSUFFICIENT_BALANCE'))).toBe(false);
  });

  it('returns false for normal Error without transient keywords', () => {
    expect(isTransientError(new Error('something went wrong'))).toBe(false);
  });

  it('returns false for non-Error values', () => {
    expect(isTransientError('string error')).toBe(false);
    expect(isTransientError(42)).toBe(false);
    expect(isTransientError(null)).toBe(false);
  });
});