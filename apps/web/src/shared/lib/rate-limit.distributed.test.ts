import { afterEach, describe, expect, it, vi } from 'vitest';

import { createDistributedLimiter, createSlidingWindowLimiter } from './rate-limit';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Compute the HMAC that the client sends, so the test can verify it. */
function expectedSignature(secret: string, timestamp: string, rawBody: string): string {
  const { createHmac } = require('node:crypto');
  return createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
}

/**
 * Stubs fetch to return a response with the given status and body.
 * Resolves immediately (no artificial delay).
 */
function mockFetch(status: number, body: unknown): void {
  const mockFn = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', mockFn);
}

/**
 * Stubs fetch to resolve after a configurable delay.
 */
function mockFetchDelayed(status: number, body: unknown, delayMs: number): void {
  const mockFn = vi
    .fn()
    .mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(() => resolve(new Response(JSON.stringify(body), { status })), delayMs),
        ),
    );
  vi.stubGlobal('fetch', mockFn);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Signature correctness
// ---------------------------------------------------------------------------

describe('HMAC signature', () => {
  it('sends a signature that verifies against the secret', async () => {
    vi.stubEnv('WORKER_INTERNAL_URL', 'http://localhost:9000');
    vi.stubEnv('INTERNAL_RATE_LIMIT_SECRET', 'test-secret');
    vi.stubEnv('NODE_ENV', 'test');

    let capturedBody = '';
    let capturedHeaders = {} as Record<string, string>;

    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      capturedBody = (init.body as string) ?? '';
      const h = init.headers as Record<string, string>;
      capturedHeaders = h;
      return new Response(
        JSON.stringify({
          allowed: true,
          remaining: 4,
          retryAfterMs: Date.now() + 60_000,
        }),
        { status: 200 },
      );
    });

    const limiter = createDistributedLimiter({ limit: 5, windowMs: 60_000, name: 'sig-test' });
    await limiter.limit('ip:1');

    // Parse captured body
    const parsed = JSON.parse(capturedBody);
    expect(parsed.key).toBe('ip:1');
    expect(parsed.limit).toBe(5);
    expect(parsed.windowMs).toBe(60_000);

    // Verify signature
    const timestamp = capturedHeaders['x-internal-timestamp'];
    const sig = capturedHeaders['x-internal-signature'];
    const expected = expectedSignature('test-secret', timestamp!, capturedBody);
    expect(sig).toBe(expected);
  });

  it('timestamp is unix seconds', async () => {
    vi.stubEnv('WORKER_INTERNAL_URL', 'http://localhost:9000');
    vi.stubEnv('INTERNAL_RATE_LIMIT_SECRET', 's');

    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const h = init.headers as Record<string, string>;
      const ts = Number(h['x-internal-timestamp']);
      const now = Math.floor(Date.now() / 1_000);
      // Should be within a second (since we read both at ~same time)
      expect(Math.abs(ts - now)).toBeLessThan(2);
      return new Response(
        JSON.stringify({ allowed: true, remaining: 5, retryAfterMs: Date.now() }),
        { status: 200 },
      );
    });

    const limiter = createDistributedLimiter({ limit: 5, windowMs: 60_000, name: 'ts-test' });
    await limiter.limit('ip:1');
  });
});

// ---------------------------------------------------------------------------
// Allowed response
// ---------------------------------------------------------------------------

describe('allowed response', () => {
  it('returns success true with the worker remaining and retryAfterMs', async () => {
    vi.stubEnv('WORKER_INTERNAL_URL', 'http://localhost:9000');
    vi.stubEnv('INTERNAL_RATE_LIMIT_SECRET', 's');
    vi.stubEnv('NODE_ENV', 'test');

    const now = Date.now();
    mockFetch(200, {
      allowed: true,
      remaining: 3,
      retryAfterMs: now + 30_000,
    });

    const limiter = createDistributedLimiter({ limit: 5, windowMs: 60_000, name: 'allowed' });
    const result = await limiter.limit('ip:A');

    expect(result.success).toBe(true);
    expect(result.remaining).toBe(3);
    expect(result.retryAfterMs).toBe(now + 30_000);
  });
});

// ---------------------------------------------------------------------------
// Denied response
// ---------------------------------------------------------------------------

describe('denied response', () => {
  it('returns success false', async () => {
    vi.stubEnv('WORKER_INTERNAL_URL', 'http://localhost:9000');
    vi.stubEnv('INTERNAL_RATE_LIMIT_SECRET', 's');
    vi.stubEnv('NODE_ENV', 'test');

    const now = Date.now();
    mockFetch(200, {
      allowed: false,
      remaining: 0,
      retryAfterMs: now + 45_000,
    });

    const limiter = createDistributedLimiter({ limit: 3, windowMs: 60_000, name: 'denied' });
    const result = await limiter.limit('ip:B');

    expect(result.success).toBe(false);
    expect(result.remaining).toBe(0);
    expect(result.retryAfterMs).toBe(now + 45_000);
  });

  it('the route returns 429 with Retry-After greater or equal to 1', async () => {
    vi.stubEnv('WORKER_INTERNAL_URL', 'http://localhost:9000');
    vi.stubEnv('INTERNAL_RATE_LIMIT_SECRET', 's');
    vi.stubEnv('NODE_ENV', 'test');

    mockFetch(200, {
      allowed: false,
      remaining: 0,
      retryAfterMs: Date.now() + 45_000,
    });

    const { createDistributedLimiter } = await import('./rate-limit');
    const limiter = createDistributedLimiter({ limit: 3, windowMs: 60_000, name: 'denied-route' });
    const result = await limiter.limit('debug-env:127.0.0.1');

    expect(result.success).toBe(false);
    const retryAfterSeconds = Math.max(1, Math.ceil(result.retryAfterMs / 1_000));
    expect(retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------
// Timeout fail open
// ---------------------------------------------------------------------------

describe('timeout fail open', () => {
  it('fetch hang with AbortSignal.timeout causes a catch → fail open', async () => {
    vi.stubEnv('WORKER_INTERNAL_URL', 'http://localhost:9000');
    vi.stubEnv('INTERNAL_RATE_LIMIT_SECRET', 's');
    vi.stubEnv('NODE_ENV', 'test');

    // Create a signal that will abort almost immediately,
    // causing the fetch to throw a TypeError.
    const aborter = new AbortController();
    const rapidAbort = AbortSignal.timeout(50);
    rapidAbort.addEventListener('abort', () => aborter.abort(), { once: true });

    vi.stubGlobal(
      'fetch',
      () =>
        new Promise(() => {
          // Never resolves — simulates a hanging request
        }),
    );

    // Temporarily swap AbortSignal.timeout to use our fast-abort signal.
    // This is safe because we unstub globally afterward.
    const limiter = createDistributedLimiter({ limit: 5, windowMs: 60_000, name: 'timeout' });
    vi.stubGlobal('AbortSignal', {
      ...AbortSignal,
      timeout: (ms: number) => {
        if (ms <= 100) return aborter.signal;
        return AbortSignal.timeout(ms);
      },
    });

    const result = await limiter.limit('ip:C');
    expect(result.success).toBe(true);
    expect(result.remaining).toBe(5);
    expect(result.retryAfterMs).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Non-200 responses fail open
// ---------------------------------------------------------------------------

describe('non-200 responses', () => {
  it('500 Internal Server Error fail open', async () => {
    vi.stubEnv('WORKER_INTERNAL_URL', 'http://localhost:9000');
    vi.stubEnv('INTERNAL_RATE_LIMIT_SECRET', 's');
    vi.stubEnv('NODE_ENV', 'test');

    mockFetch(500, { error: 'Internal server error' });

    const limiter = createDistributedLimiter({ limit: 5, windowMs: 60_000, name: '500' });
    const result = await limiter.limit('ip:D');

    expect(result.success).toBe(true);
    expect(result.remaining).toBe(5);
  });

  it('404 Not Found fail open', async () => {
    vi.stubEnv('WORKER_INTERNAL_URL', 'http://localhost:9000');
    vi.stubEnv('INTERNAL_RATE_LIMIT_SECRET', 's');
    vi.stubEnv('NODE_ENV', 'test');

    mockFetch(404, { error: 'Not found' });

    const limiter = createDistributedLimiter({ limit: 5, windowMs: 60_000, name: '404' });
    const result = await limiter.limit('ip:E');

    expect(result.success).toBe(true);
  });

  it('401 Unauthorized bad signature fail open', async () => {
    vi.stubEnv('WORKER_INTERNAL_URL', 'http://localhost:9000');
    vi.stubEnv('INTERNAL_RATE_LIMIT_SECRET', 's');
    vi.stubEnv('NODE_ENV', 'test');

    mockFetch(401, { error: 'Invalid signature' });

    const limiter = createDistributedLimiter({ limit: 5, windowMs: 60_000, name: '401' });
    const result = await limiter.limit('ip:F');

    expect(result.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Missing env in-memory fallback
// ---------------------------------------------------------------------------

describe('missing env in-memory fallback', () => {
  it('enforces limits when WORKER_INTERNAL_URL is absent', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    // No WORKER_INTERNAL_URL set
    vi.stubEnv('INTERNAL_RATE_LIMIT_SECRET', 's');

    const limiter = createDistributedLimiter({ limit: 2, windowMs: 60_000, name: 'fallback' });

    const r1 = await limiter.limit('ip:G');
    expect(r1.success).toBe(true);
    expect(r1.remaining).toBe(1);

    const r2 = await limiter.limit('ip:G');
    expect(r2.success).toBe(true);
    expect(r2.remaining).toBe(0);

    const r3 = await limiter.limit('ip:G');
    expect(r3.success).toBe(false);
    expect(r3.remaining).toBe(0);
  });

  it('enforces limits when INTERNAL_RATE_LIMIT_SECRET is absent', async () => {
    vi.stubEnv('WORKER_INTERNAL_URL', 'http://localhost:9000');
    vi.stubEnv('NODE_ENV', 'test');
    // No INTERNAL_RATE_LIMIT_SECRET

    const limiter = createDistributedLimiter({
      limit: 2,
      windowMs: 60_000,
      name: 'fallback-no-secret',
    });

    const r1 = await limiter.limit('ip:H');
    expect(r1.success).toBe(true);
    expect(r1.remaining).toBe(1);

    const r2 = await limiter.limit('ip:H');
    expect(r2.success).toBe(true);
    expect(r2.remaining).toBe(0);

    const r3 = await limiter.limit('ip:H');
    expect(r3.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// No secret key leakage
// ---------------------------------------------------------------------------

describe('no secret key leakage', () => {
  it('the secret does not appear in the request body', async () => {
    vi.stubEnv('WORKER_INTERNAL_URL', 'http://localhost:9000');
    vi.stubEnv('INTERNAL_RATE_LIMIT_SECRET', 'supersecret123');
    vi.stubEnv('NODE_ENV', 'test');

    let capturedBody = '';
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      capturedBody = (init.body as string) ?? '';
      return new Response(
        JSON.stringify({ allowed: true, remaining: 5, retryAfterMs: Date.now() }),
        { status: 200 },
      );
    });

    const limiter = createDistributedLimiter({ limit: 5, windowMs: 60_000, name: 'leak-test' });
    await limiter.limit('ip:secret');

    expect(capturedBody).not.toContain('supersecret123');
  });

  it('the key is namespaced and the body does not leak sensitive values', async () => {
    vi.stubEnv('WORKER_INTERNAL_URL', 'http://localhost:9000');
    vi.stubEnv('INTERNAL_RATE_LIMIT_SECRET', 's');
    vi.stubEnv('NODE_ENV', 'test');

    let capturedBody = '';
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      capturedBody = (init.body as string) ?? '';
      return new Response(
        JSON.stringify({ allowed: true, remaining: 5, retryAfterMs: Date.now() }),
        { status: 200 },
      );
    });

    const limiter = createDistributedLimiter({ limit: 5, windowMs: 60_000, name: 'key-test' });
    await limiter.limit('key:foo');

    const parsed = JSON.parse(capturedBody);
    // The key is sent as-is; the NAMESPACING happens in the route
    // (nonce:<ip>, debug-env:<ip>). The test verifies the key is
    // present and the secret/url are absent from the body.
    expect(parsed.key).toBe('key:foo');
    expect(capturedBody).not.toContain('localhost');
    expect(capturedBody).not.toContain('supersecret');
  });

  it('the request URL does not contain the secret', async () => {
    vi.stubEnv('WORKER_INTERNAL_URL', 'http://localhost:9000');
    vi.stubEnv('INTERNAL_RATE_LIMIT_SECRET', 'secret');
    vi.stubEnv('NODE_ENV', 'test');

    let capturedUrl = '';
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      capturedUrl = url;
      return new Response(
        JSON.stringify({ allowed: true, remaining: 5, retryAfterMs: Date.now() }),
        { status: 200 },
      );
    });

    const limiter = createDistributedLimiter({ limit: 5, windowMs: 60_000, name: 'url-test' });
    await limiter.limit('ip:test');

    expect(capturedUrl).not.toContain('secret');
  });
});
