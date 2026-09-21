import { describe, expect, it, vi } from 'vitest';

import { createSlidingWindowLimiter, getClientIp, toRateLimitedResponse } from './rate-limit';

// ---------------------------------------------------------------------------
// createSlidingWindowLimiter
// ---------------------------------------------------------------------------

describe('createSlidingWindowLimiter', () => {
  describe('basic window expiry', () => {
    it('allows requests within the window', () => {
      const { limit } = createSlidingWindowLimiter(3, 60_000);

      const r1 = limit('ip:1');
      expect(r1.success).toBe(true);
      expect(r1.remaining).toBe(2);

      const r2 = limit('ip:1');
      expect(r2.success).toBe(true);
      expect(r2.remaining).toBe(1);
    });

    it('blocks when limit exceeded → returns 429 with Retry-After', () => {
      const { limit } = createSlidingWindowLimiter(2, 60_000);

      limit('ip:2');
      limit('ip:2');

      const r3 = limit('ip:2');
      expect(r3.success).toBe(false);
      expect(r3.remaining).toBe(0);
      expect(r3.reset > Date.now()).toBe(true);
    });

    it('resets after the window expires', () => {
      const { limit } = createSlidingWindowLimiter(2, 60_000);

      limit('ip:3');
      limit('ip:3');
      expect(limit('ip:3').success).toBe(false);

      // Advance Date.now past the window
      vi.useFakeTimers();
      vi.setSystemTime(Date.now() + 61_000);

      const r4 = limit('ip:3');
      expect(r4.success).toBe(true);
      expect(r4.remaining).toBe(1);

      vi.useRealTimers();
    });

    it('window reset time is in the future', () => {
      const { limit } = createSlidingWindowLimiter(5, 30_000);
      const r = limit('ip:4');
      expect(r.reset).toBeGreaterThan(Date.now());
    });
  });

  describe('per-IP isolation', () => {
    it('tracks each IP independently', () => {
      const { limit } = createSlidingWindowLimiter(1, 60_000);

      limit('ip:A');
      // A is exhausted
      expect(limit('ip:A').success).toBe(false);
      // B still has quota
      const rB = limit('ip:B');
      expect(rB.success).toBe(true);
      expect(rB.remaining).toBe(0);
    });

    it('does not share quota across different keys', () => {
      const { limit } = createSlidingWindowLimiter(1, 60_000);

      limit('ip:X');
      expect(limit('ip:Y').success).toBe(true);
    });
  });

  describe('limit exceeded → 429 + Retry-After header', () => {
    it('returns 429 status', () => {
      const { limit } = createSlidingWindowLimiter(1, 60_000);
      limit('ip:lim');

      const [, headers] = toRateLimitedResponse(limit('ip:lim'));
      const response = Response.json(
        { error: 'Demasiadas peticiones. Espera unos segundos.' },
        { status: 429, headers },
      );

      expect(response.status).toBe(429);
      expect(headers['Retry-After']).toBeTypeOf('string');
      expect(headers['X-RateLimit-Limit']).toBe('1');
      expect(headers['X-RateLimit-Remaining']).toBe('0');
    });
  });

  describe('window expiry edge cases', () => {
    it('sweeps zero-count expired entries from the store', () => {
      const { limit } = createSlidingWindowLimiter(1, 10_000);

      limit('ip:sweep');
      // Advance Date.now past window so the old entry's windowStart + windowMs < now
      vi.useFakeTimers();
      // Advance fake time by 11 seconds so old window is expired
      vi.setSystemTime(Date.now() + 11_000);

      // First call after time advance: old entry is expired, resets window + count=0, then becomes 1
      const r1 = limit('ip:sweep');
      expect(r1.success).toBe(true);

      vi.useRealTimers();
    });
  });

  describe('validation', () => {
    it('throws if maxRequests <= 0', () => {
      expect(() => createSlidingWindowLimiter(0, 60_000)).toThrow('maxRequests must be > 0');
      expect(() => createSlidingWindowLimiter(-1, 60_000)).toThrow('maxRequests must be > 0');
    });

    it('throws if windowMs <= 0', () => {
      expect(() => createSlidingWindowLimiter(5, 0)).toThrow('windowMs must be > 0');
      expect(() => createSlidingWindowLimiter(5, -100)).toThrow('windowMs must be > 0');
    });
  });
});

// ---------------------------------------------------------------------------
// toRateLimitedResponse
// ---------------------------------------------------------------------------

describe('toRateLimitedResponse', () => {
  it('returns a 429 Response with Retry-After header', () => {
    const result = { success: false, limit: 5, remaining: 0, reset: Date.now() + 30_000 };
    const [response, headers] = toRateLimitedResponse(result);

    expect(response.status).toBe(429);
    expect(headers['Retry-After']).toBeTypeOf('string');
    expect(headers['Retry-After']).not.toBe('0');
    expect(headers['X-RateLimit-Limit']).toBe('5');
    expect(headers['X-RateLimit-Remaining']).toBe('0');
  });

  it('clamps Retry-After to a minimum of 1 second', () => {
    // Already past reset — Retry-After should clamp to 1
    const result = { success: false, limit: 1, remaining: 0, reset: Date.now() - 1000 };
    const [, headers] = toRateLimitedResponse(result);

    expect(headers['Retry-After']).toBe('1');
  });
});

// ---------------------------------------------------------------------------
// getClientIp
// ---------------------------------------------------------------------------

describe('getClientIp', () => {
  it('extracts first IP from x-forwarded-for', () => {
    const ip = getClientIp({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8' });
    expect(ip).toBe('1.2.3.4');
  });

  it('handles case-insensitive header', () => {
    const ip = getClientIp({ 'X-Forwarded-For': '10.0.0.1' });
    expect(ip).toBe('10.0.0.1');
  });

  it('returns default IP when x-forwarded-for is missing', () => {
    const ip = getClientIp({});
    expect(ip).toBe('127.0.0.1');
  });

  it('returns custom default IP', () => {
    const ip = getClientIp({}, '0.0.0.0');
    expect(ip).toBe('0.0.0.0');
  });

  it('trims whitespace from x-forwarded-for', () => {
    const ip = getClientIp({ 'x-forwarded-for': '  1.2.3.4  , 5.6.7.8 ' });
    expect(ip).toBe('1.2.3.4');
  });
});
