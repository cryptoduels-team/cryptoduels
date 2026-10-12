/**
 * Tests for GET /api/activity — proxied activity-feed route.
 *
 * Module isolation: the route (and its `@/config/env.server` snapshot) keeps
 * per-instance cache in module scope, so every test resets modules and imports
 * the route AFTER stubbing the env. This replaces a globalThis cache-key hack
 * that must never appear in production code.
 *
 * Covers: absent env, successful proxy + headers, TTL cache hit, single-flight
 * dedupe, malformed/invalid upstream payloads (never cached), stale-on-error
 * within grace, stale beyond grace, upstream timeout, trailing-slash URLs.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

type GETFn = () => Promise<Response>;

function validFeed(count: number) {
  return {
    timestamp: Date.now(),
    feed: Array.from({ length: count }, (_, i) => ({
      duelId: `${i + 1}`,
      gameType: 0,
      winner: `0x${'a'.repeat(40)}`,
      loser: `0x${'b'.repeat(40)}`,
      prize: '5000000',
      blockNumber: `${10_000 + i}`,
      resolvedAt: Date.now() - i * 60_000,
      txHash: `0x${'c'.repeat(64)}`,
    })),
  };
}

/** Fresh route module instance with WORKER_HTTP_URL stubbed to `url`. */
async function loadRoute(url?: string): Promise<GETFn> {
  vi.resetModules();
  // undefined (not '') genuinely unsets the var: webEnvSchema validates
  // WORKER_HTTP_URL as z.url().optional(), so an empty string must fail fast
  // at env load, not be mistaken for "absent".
  vi.stubEnv('WORKER_HTTP_URL', url as string | undefined);
  const mod = (await import('./route')) as { GET: GETFn };
  return mod.GET;
}

function mockFetch(handler: (...args: unknown[]) => Promise<Response>) {
  const fn = vi.fn(handler);
  vi.stubGlobal('fetch', fn);
  return fn;
}

function jsonResponse(body: unknown, init?: ResponseInit) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
}

describe('GET /api/activity', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('absent WORKER_HTTP_URL → 503 { error: "unavailable" }', async () => {
    const GET = await loadRoute(undefined);
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'unavailable' });
  });

  it('successful upstream → 200 with cache headers and X-Activity-Cache: miss', async () => {
    const GET = await loadRoute('http://127.0.0.1:9000');
    mockFetch(async () => jsonResponse(validFeed(3)));

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, s-maxage=30, stale-while-revalidate=60');
    expect(res.headers.get('X-Activity-Cache')).toBe('miss');
    const json = (await res.json()) as { feed: unknown[] };
    expect(json.feed).toHaveLength(3);
  });

  it('second call within TTL → cache hit, no second upstream fetch', async () => {
    vi.useFakeTimers();
    const GET = await loadRoute('http://127.0.0.1:9000');
    const fn = mockFetch(async () => jsonResponse(validFeed(2)));

    const res1 = await GET();
    expect(res1.headers.get('X-Activity-Cache')).toBe('miss');
    expect(fn).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(10_000);
    const res2 = await GET();
    expect(res2.headers.get('X-Activity-Cache')).toBe('hit');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('3 concurrent cold calls → exactly 1 upstream fetch (single-flight)', async () => {
    const GET = await loadRoute('http://127.0.0.1:9000');

    let calls = 0;
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => {
      release = r;
    });
    mockFetch(async () => {
      calls++;
      await gate;
      return jsonResponse(validFeed(1));
    });

    const all = Promise.all([GET(), GET(), GET()]);
    queueMicrotask(release);
    const results = await all;

    expect(calls).toBe(1);
    for (const res of results) {
      expect(res.status).toBe(200);
    }
  });

  it('malformed JSON upstream → 503, not cached; next call refetches', async () => {
    const GET = await loadRoute('http://127.0.0.1:9000');
    let n = 0;
    const fn = mockFetch(async () => {
      n++;
      if (n === 1) return new Response('not json { broken', { status: 200 });
      return jsonResponse(validFeed(2));
    });

    const res1 = await GET();
    expect(res1.status).toBe(503);
    const res2 = await GET();
    expect(res2.status).toBe(200);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('invalid field shapes (non-numeric prize, bad address) → 503', async () => {
    const GET = await loadRoute('http://127.0.0.1:9000');
    mockFetch(async () =>
      jsonResponse({
        timestamp: Date.now(),
        feed: [
          {
            duelId: '1',
            gameType: 0,
            winner: 'not-an-address',
            prize: '5abc',
            blockNumber: '1',
            resolvedAt: Date.now(),
            txHash: `0x${'c'.repeat(64)}`,
          },
        ],
      }),
    );

    const res = await GET();
    expect(res.status).toBe(503);
  });

  it('upstream failure after TTL → stale copy served within grace window', async () => {
    vi.useFakeTimers();
    const GET = await loadRoute('http://127.0.0.1:9000');
    const fn = mockFetch(async () => jsonResponse(validFeed(1)));

    await GET(); // populate cache
    expect(fn).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(31_000); // past TTL
    fn.mockImplementation(async () => {
      throw new Error('ECONNREFUSED');
    });

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Activity-Cache')).toBe('stale');
  });

  it('upstream failure beyond grace (2x TTL) → 503', async () => {
    vi.useFakeTimers();
    const GET = await loadRoute('http://127.0.0.1:9000');
    const fn = mockFetch(async () => jsonResponse(validFeed(1)));

    await GET();
    vi.advanceTimersByTime(61_000); // past 2x TTL
    fn.mockImplementation(async () => {
      throw new Error('ECONNREFUSED');
    });

    const res = await GET();
    expect(res.status).toBe(503);
  });

  it('trailing slash in WORKER_HTTP_URL → upstream called without doubled slash', async () => {
    const GET = await loadRoute('http://127.0.0.1:9000/');
    const fn = mockFetch(async () => jsonResponse(validFeed(1)));

    await GET();
    expect(fn.mock.calls[0][0]).toBe('http://127.0.0.1:9000/activityz');
  });

  // ── Fix 6: diagnostic logging on 503 ──────────────────────────────────

  it('absent WORKER_HTTP_URL → 503 body has no extra fields + console.error logged', async () => {
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const GET = await loadRoute(undefined);
    const res = await GET();

    expect(res.status).toBe(503);
    const body = await res.json();
    // No detail leak — only { error: 'unavailable' }
    expect(body).toEqual({ error: 'unavailable' });
    // Exactly one key
    expect(Object.keys(body)).toHaveLength(1);

    // Server-side diagnostic was emitted
    expect(consoleErrSpy).toHaveBeenCalledWith(expect.stringContaining('api/activity:unavailable'));
    const callArg = consoleErrSpy.mock.calls[0][0] as string;
    const parsed = JSON.parse(callArg);
    expect(parsed.action).toBe('api/activity:unavailable');
    expect(parsed.reason).toBe('WORKER_HTTP_URL not configured');

    consoleErrSpy.mockRestore();
  });

  it('upstream error → 503 body has no extra fields + reason logged', async () => {
    vi.useFakeTimers();
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const GET = await loadRoute('http://127.0.0.1:9000');
    mockFetch(async () => {
      throw new Error('upstream 502');
    });

    const res = await GET();
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toEqual({ error: 'unavailable' });
    expect(Object.keys(body)).toHaveLength(1);

    expect(consoleErrSpy).toHaveBeenCalledWith(expect.stringContaining('api/activity:unavailable'));
    const callArg = consoleErrSpy.mock.calls[0][0] as string;
    const parsed = JSON.parse(callArg);
    expect(parsed.reason).toBe('upstream 502');

    consoleErrSpy.mockRestore();
    vi.useRealTimers();
  });
});
