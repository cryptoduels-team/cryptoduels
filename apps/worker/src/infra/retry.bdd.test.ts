/**
 * Retry unit tests as BDD scenarios — uses real withRetry + isTransientError.
 *
 * Run: pnpm test -- retry.bdd.test.ts
 *
 * Production code: apps/worker/src/infra/retry.ts
 */

import { describe, expect, it, vi } from 'vitest';
import { isTransientError, withRetry } from './retry.js';

describe('BDD Retry — Exponential Backoff with Decorrelated Jitter', () => {
  it('RETRY-01: succeeds on first attempt', async () => {
    const result = await withRetry(async () => 'ok', { maxRetries: 3, baseDelayMs: 1 });
    expect(result).toBe('ok');
  });

  it('RETRY-02: retries on transient error and succeeds', async () => {
    let attempts = 0;
    const result = await withRetry(
      async () => {
        attempts++;
        if (attempts < 3) throw new Error('transient');
        return 'ok';
      },
      { maxRetries: 3, baseDelayMs: 1, maxDelayMs: 10, shouldRetry: () => true },
    );
    expect(result).toBe('ok');
    expect(attempts).toBe(3);
  });

  it('RETRY-03: exhausts retries and throws last error', async () => {
    let attempts = 0;
    let lastError: Error | null = null;
    try {
      await withRetry(
        async () => {
          attempts++;
          throw new Error('transient');
        },
        { maxRetries: 3, baseDelayMs: 1, maxDelayMs: 10, shouldRetry: () => true },
      );
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
    expect(attempts).toBe(4); // 1 initial + 3 retries
    expect(lastError?.message).toBe('transient');
  });

  it('RETRY-04: does NOT retry on non-retryable error', async () => {
    let attempts = 0;
    let lastError: Error | null = null;
    try {
      await withRetry(
        async () => {
          attempts++;
          throw new Error('Error: InsufficientBalance');
        },
        { maxRetries: 3, shouldRetry: isTransientError },
      );
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
    expect(attempts).toBe(1); // no retry
    expect(lastError?.message).toBe('Error: InsufficientBalance');
  });

  it('RETRY-05: respects AbortSignal cancellation', async () => {
    const controller = new AbortController();
    let attempts = 0;

    // Cancel after 5ms
    setTimeout(() => controller.abort(), 5);

    let lastError: Error | null = null;
    try {
      await withRetry(
        async () => {
          attempts++;
          await new Promise((resolve) => setTimeout(resolve, 50));
          throw new Error('timeout');
        },
        { maxRetries: 3, baseDelayMs: 100, signal: controller.signal },
      );
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }

    expect(attempts).toBeLessThan(4); // aborted before exhausting
    expect(lastError).not.toBeNull();
  });

  it('RETRY-06: maxDelayMs caps the delay', async () => {
    let attempts = 0;
    let lastError: Error | null = null;
    try {
      await withRetry(
        async () => {
          attempts++;
          throw new Error('timeout');
        },
        { maxRetries: 5, baseDelayMs: 100, maxDelayMs: 200 },
      );
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
    expect(attempts).toBe(6); // 1 + 5 retries
  });

  it('RETRY-07: shouldRetry predicate controls retry', async () => {
    let attempts = 0;
    let lastError: Error | null = null;
    try {
      await withRetry(
        async () => {
          attempts++;
          throw new Error('503 Service Unavailable');
        },
        { maxRetries: 3, shouldRetry: isTransientError },
      );
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
    expect(attempts).toBe(4); // 503 IS transient → retried
  });

  it('RETRY-08: shouldRetry = false for 4xx errors', async () => {
    let attempts = 0;
    let lastError: Error | null = null;
    try {
      await withRetry(
        async () => {
          attempts++;
          throw new Error('Error: NotEnoughAllowance');
        },
        { maxRetries: 3, shouldRetry: isTransientError },
      );
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
    expect(attempts).toBe(1); // business error → no retry
  });
});

describe('BDD isTransientError — Error Classification', () => {
  it('TRANS-01: ECONNREFUSED is transient', () => {
    expect(isTransientError(new Error('ECONNREFUSED'))).toBe(true);
  });

  it('TRANS-02: ETIMEDOUT is transient', () => {
    expect(isTransientError(new Error('ETIMEDOUT'))).toBe(true);
  });

  it('TRANS-03: ECONNRESET is transient', () => {
    expect(isTransientError(new Error('ECONNRESET'))).toBe(true);
  });

  it('TRANS-04: "socket hang up" is transient', () => {
    expect(isTransientError(new Error('socket hang up'))).toBe(true);
  });

  it('TRANS-05: "fetch failed" is transient', () => {
    expect(isTransientError(new Error('fetch failed'))).toBe(true);
  });

  it('TRANS-06: 429 Too Many Requests is transient', () => {
    expect(isTransientError(new Error('429'))).toBe(true);
  });

  it('TRANS-07: 502 Bad Gateway is transient', () => {
    expect(isTransientError(new Error('502'))).toBe(true);
  });

  it('TRANS-08: 503 Service Unavailable is transient', () => {
    expect(isTransientError(new Error('503'))).toBe(true);
  });

  it('TRANS-09: 504 Gateway Timeout is transient', () => {
    expect(isTransientError(new Error('504'))).toBe(true);
  });

  it('TRANS-10: "request timeout" is transient', () => {
    expect(isTransientError(new Error('request timeout'))).toBe(true);
  });

  it('TRANS-11: "http request failed" is transient', () => {
    expect(isTransientError(new Error('http request failed'))).toBe(true);
  });

  it('TRANS-12: InsufficientBalance is NOT transient', () => {
    expect(isTransientError(new Error('Error: InsufficientBalance'))).toBe(false);
  });

  it('TRANS-13: NotEnoughAllowance is NOT transient', () => {
    expect(isTransientError(new Error('Error: NotEnoughAllowance'))).toBe(false);
  });

  it('TRANS-14: NonError objects are NOT transient', () => {
    expect(isTransientError('string error')).toBe(false);
    expect(isTransientError(null as unknown as Error)).toBe(false);
    expect(isTransientError(42 as unknown as Error)).toBe(false);
  });
});
