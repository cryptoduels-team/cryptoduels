/**
 * Tests for GET /api/stats — proxied product counters.
 *
 * Same isolation model as /api/activity: the route keeps a module-scope cache,
 * so every test resets modules and imports the route AFTER stubbing the env.
 *
 * Covers, in risk order: no invented numbers (503 everywhere we cannot measure),
 * TTL cache, single-flight dedupe, strict payload validation (rejects strings,
 * negatives and floats before caching), stale-on-error inside the grace window,
 * stale beyond grace, upstream timeout, and trailing-slash URLs.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

type GETFn = () => Promise<Response>;

function validStats(overrides: Record<string, unknown> = {}) {
  return {
    timestamp: Date.now(),
    stats: {
      activeDuels: 2,
      queued: 3,
      escrowUsdc: 38,
      resolvedToday: 1234,
      avgResolutionMs: 8400,
      ...overrides,
    },
  };
}

/** Fresh route module instance with WORKER_HTTP_URL stubbed to `url`. */
async function loadRoute(url?: string): Promise<GETFn> {
  vi.resetModules();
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

describe('GET /api/stats', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('logs the reason when it cannot serve, so a missing ticker is traceable', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const GET = await loadRoute(undefined);
      await GET();

      expect(spy).toHaveBeenCalledTimes(1);
      // Shape and name match the sibling /api/activity route.
      expect(JSON.parse(String(spy.mock.calls[0]?.[0]))).toEqual({
        action: 'api/stats:unavailable',
        reason: 'not_configured',
      });
    } finally {
      spy.mockRestore();
    }
  });

  it('absent WORKER_HTTP_URL → 503, no numbers', async () => {
    const GET = await loadRoute(undefined);
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'unavailable' });
  });

  it('successful upstream → 200 with the four aggregates', async () => {
    const GET = await loadRoute('http://127.0.0.1:9000');
    mockFetch(async () => jsonResponse(validStats()));

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Stats-Cache')).toBe('miss');
    expect(await res.json()).toEqual({
      timestamp: expect.any(Number),
      stats: {
        activeDuels: 2,
        queued: 3,
        escrowUsdc: 38,
        resolvedToday: 1234,
        avgResolutionMs: 8400,
      },
    });
  });

  it('second call within TTL → cache hit, one upstream fetch', async () => {
    vi.useFakeTimers();
    const GET = await loadRoute('http://127.0.0.1:9000');
    const fn = mockFetch(async () => jsonResponse(validStats()));

    await GET();
    const res2 = await GET();
    expect(res2.headers.get('X-Stats-Cache')).toBe('fresh');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('concurrent calls share one upstream request (single-flight)', async () => {
    const GET = await loadRoute('http://127.0.0.1:9000');
    const fn = mockFetch(async () => jsonResponse(validStats()));

    await Promise.all([GET(), GET(), GET()]);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('normalizes a trailing slash', async () => {
    const GET = await loadRoute('http://127.0.0.1:9000/');
    const fn = mockFetch(async () => jsonResponse(validStats()));
    await GET();
    expect(fn.mock.calls[0][0]).toBe('http://127.0.0.1:9000/statsz');
  });

  it('upstream 503 → 503, never a zero', async () => {
    const GET = await loadRoute('http://127.0.0.1:9000');
    mockFetch(async () => jsonResponse({ error: 'unavailable' }, { status: 503 }));

    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'unavailable' });
  });

  it.each([
    ['a numeric string', { queued: '5' }],
    ['a negative count', { activeDuels: -1 }],
    ['a float', { resolvedToday: 1.5 }],
    ['a missing field', { resolvedToday: undefined }],
  ])('rejects %s in the payload and does not cache it', async (_label, overrides) => {
    const GET = await loadRoute('http://127.0.0.1:9000');
    const fn = mockFetch(async () => jsonResponse(validStats(overrides)));

    const res = await GET();
    expect(res.status).toBe(503);

    // A later good read must still hit the network: nothing invalid was cached.
    fn.mockImplementation(async () => jsonResponse(validStats()));
    const res2 = await GET();
    expect(res2.status).toBe(200);
    expect(res2.headers.get('X-Stats-Cache')).toBe('miss');
  });

  it('serves the stale copy once inside the grace window', async () => {
    vi.useFakeTimers();
    const GET = await loadRoute('http://127.0.0.1:9000');
    const fn = mockFetch(async () => jsonResponse(validStats()));

    await GET();
    fn.mockImplementation(async () => jsonResponse({ error: 'down' }, { status: 500 }));
    vi.advanceTimersByTime(31_000);

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Stats-Cache')).toBe('stale');
  });

  it('returns 503 once the stale copy is beyond the grace window', async () => {
    vi.useFakeTimers();
    const GET = await loadRoute('http://127.0.0.1:9000');
    const fn = mockFetch(async () => jsonResponse(validStats()));

    await GET();
    fn.mockImplementation(async () => jsonResponse({ error: 'down' }, { status: 500 }));
    vi.advanceTimersByTime(61_000);

    const res = await GET();
    expect(res.status).toBe(503);
  });

  it('an aborted upstream (timeout) → 503, not a hang', async () => {
    const GET = await loadRoute('http://127.0.0.1:9000');
    mockFetch(
      () =>
        new Promise((_resolve, reject) => {
          reject(new DOMException('Aborted', 'AbortError'));
        }),
    );

    const res = await GET();
    expect(res.status).toBe(503);
  });
});
