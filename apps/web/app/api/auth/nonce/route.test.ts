/**
 * GET /api/auth/nonce — the SIWE nonce endpoint (auth boundary).
 *
 * The route is the first message of the SIWE flow. The tests below pin the
 * two contracts that matter: the nonce it returns is fresh entropy (never
 * `generateSiweNonce`, whose consecutive outputs shared 95/96 chars under
 * the viem 2.57.x pin — R1 BLOCKER-downgraded), and the rate limit answers
 * with the documented headers when the flood gate trips.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type GETFn = (request: Request) => Promise<Response>;

// `next/headers` throws outside a request scope; the route only reads the IP
// header, so a mock returning the same header map the requests carry keeps
// the route under test without a full Next server.
type HeaderBag = { get: (name: string) => string | null };
type HeadersFn = () => Promise<HeaderBag>;
const mockHeaders = vi.fn<HeadersFn>();
vi.mock('next/headers', () => ({ headers: () => mockHeaders() }));

async function loadRoute(): Promise<GETFn> {
  vi.resetModules();
  const mod = (await import('./route')) as { GET: GETFn };
  return mod.GET;
}

function get(ip = '203.0.113.7'): Request {
  mockHeaders.mockResolvedValue({
    get: (name: string) => (name === 'x-forwarded-for' ? ip : null),
  });
  return new Request('https://cryptoduels.example/api/auth/nonce');
}

// Distributed gateway disabled: without WORKER_INTERNAL_URL/SECRET the
// limiter falls back to the in-memory sliding window, which is what the
// flood tests exercise.
const fetchMock = vi.hoisted(() => vi.fn());

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /api/auth/nonce', () => {
  it('NC.1 — returns a 64-char hex nonce from fresh entropy (no viem uid(96))', async () => {
    const GET = await loadRoute();
    const res = await GET(get());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { nonce: string };
    // randomBytes(32).toString('hex') = 64 hex chars. generateSiweNonce()
    // returned 96 base62 chars — the shape assertion alone distinguishes
    // the two implementations.
    expect(body.nonce).toMatch(/^[0-9a-f]{64}$/);
  });

  it('NC.2 — two requests return different nonces (no consecutive-prefix weakness)', async () => {
    const GET = await loadRoute();
    const a = (await (await GET(get('198.51.100.1'))).json()) as { nonce: string };
    const b = (await (await GET(get('198.51.100.1'))).json()) as { nonce: string };
    expect(a.nonce).not.toBe(b.nonce);
    // The viem 2.57.x weakness: consecutive nonces shared 95/96 chars.
    // Hex from randomBytes shares no long common prefix.
    let shared = 0;
    for (let i = 0; i < a.nonce.length; i++) {
      if (a.nonce[i] !== b.nonce[i]) break;
      shared++;
    }
    expect(shared).toBeLessThan(4);
  });

  it('NC.3 — trips the 5/60s sliding window with Retry-After and the limit headers', async () => {
    const GET = await loadRoute();
    const ip = '192.0.2.77';
    for (let i = 0; i < 5; i++) {
      const ok = await GET(get(ip));
      expect(ok.status).toBe(200);
    }
    const blocked = await GET(get(ip));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Retry-After')).toBeTruthy();
    expect(blocked.headers.get('X-RateLimit-Limit')).toBe('5');
    expect(blocked.headers.get('X-RateLimit-Remaining')).toBe('0');
    const body = (await blocked.json()) as { error: string };
    expect(body.error).toContain('Demasiadas peticiones');
  });

  it('NC.4 — a different IP still gets a nonce after one IP is flood-gated', async () => {
    const GET = await loadRoute();
    const flooded = '192.0.2.78';
    for (let i = 0; i < 5; i++) await GET(get(flooded));
    expect((await GET(get(flooded))).status).toBe(429);
    const other = await GET(get('198.51.100.9'));
    expect(other.status).toBe(200);
  });
});
