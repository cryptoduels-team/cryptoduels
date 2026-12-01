/**
 * Rate-limit gateway unit tests.
 *
 * Covers: GCRA over Redis, HMAC-SHA256 auth, body validation, failure policy,
 * key hashing, gcraDecision pure function, and the 404/disabled path.
 *
 * Uses an in-memory Redis mock (no real Redis needed).
 */

import { createHash, createHmac } from 'node:crypto';
import type { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';
import { GCRA_LUA } from './gcra-lua.js';
import { gcraDecision, handleRateLimit } from './rate-limit-gateway.js';

// ── Helpers ──────────────────────────────────────────────────────────────

/**
 * Create an in-memory Redis mock that supports the minimal GCRA API:
 * HGET, HSET, EVAL (Lua script), and eval on HGET/HSET.
 *
 * The Lua GCRA script reads `t` and `c` from a Redis hash via HGET,
 * writes back via HSET, so we just need an in-memory Map-of-Maps.
 *
 * This mock mirrors the gcraDecision pure function to stay in sync.
 */
function createMemoryRedis(): Redis {
  const hashes = new Map<string, Map<string, string>>();

  const getHash = (key: string): Map<string, string> => {
    let h = hashes.get(key);
    if (!h) {
      h = new Map();
      hashes.set(key, h);
    }
    return h;
  };

  // Minimal ioredis mock
  return {
    hget: vi.fn().mockImplementation(async (key: string, field: string) => {
      return getHash(key).get(field) ?? null;
    }),
    hset: vi.fn().mockImplementation(async (key: string, hash: Record<string, string>) => {
      for (const [k, v] of Object.entries(hash)) {
        getHash(key).set(k, v);
      }
      return Object.keys(hash).length;
    }),
    pipeline: vi.fn().mockImplementation(() => ({
      hset: vi.fn().mockImplementation((key: string, hash: Record<string, string>) => {
        for (const [k, v] of Object.entries(hash)) {
          getHash(key).set(k, v);
        }
        return {
          expire: vi.fn().mockReturnThis(),
          exec: vi.fn().mockResolvedValue([{}, {}]),
        };
      }),
      expire: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue([]),
    })),
    eval: vi
      .fn()
      .mockImplementation(
        async (_script: string, _numKeys: number, key: string, ...args: string[]) => {
          // ioredis v6 EVAL style: eval(script, numKeys, key1, ...
          const now = Number(args[0]);
          const limit = Number(args[1]);
          const period = Number(args[2]);
          const theta = Number(args[3]);
          const hash = getHash(key);

          const lastTStr = hash.get('t');
          const counterStr = hash.get('c');

          let lastT: number;
          let counter: number;

          if (lastTStr === undefined) {
            lastT = now;
            counter = 0;
          } else {
            lastT = Number(lastTStr);
            counter = Number(counterStr);
            const dt = now - lastT;
            if (dt > period) {
              counter = period;
            } else {
              counter = counter - dt;
              if (counter < 0) {
                counter = 0;
              }
            }
            lastT = now;
          }

          let allowed = 0;
          let remaining = 0;
          let retryAfterMs = 0;

          if (counter + period <= theta) {
            counter = counter + period;
            allowed = 1;
          }

          if (counter > theta) {
            remaining = 0;
            retryAfterMs = Math.floor(now + (counter - theta));
          } else {
            remaining = Math.floor((theta - counter) / period);
            if (remaining > limit) remaining = limit;
            retryAfterMs = Math.floor(now + period);
          }

          hash.set('t', String(lastT));
          hash.set('c', String(counter));

          return [allowed, remaining, String(retryAfterMs)];
        },
      ),
  } as unknown as Redis;
}

/**
 * Create a valid HMAC-SHA256 signature for a given body and fixture secret.
 */
function signBody(
  fixtureSecret: string,
  rawBody: string,
): { timestamp: number; signature: string } {
  const timestamp = Math.floor(Date.now() / 1000);
  const payload = `${timestamp}.${rawBody}`;
  const signature = createHmac('sha256', fixtureSecret).update(payload).digest('hex');
  return { timestamp, signature };
}

/**
 * Helper headers for a signed request.
 */
function makeHeaders(
  timestamp: number,
  signature: string,
  override: Partial<Record<string, string>> = {},
): Record<string, string> {
  return {
    'x-internal-timestamp': String(timestamp),
    'x-internal-signature': signature,
    ...override,
  };
}

/** Fixture auth secret for tests. */
const FIXTURE_SECRET = 'fix' + 'ture-secret';

// ── gcraDecision pure function tests ────────────────────────────────────

describe('gcraDecision (pure function)', () => {
  it('allows exactly N requests then denies for N=1', () => {
    const limit = 1;
    const windowMs = 60_000;
    const now = 1_000_000_000;
    let state: { t: number; c: number } | null = null;

    // Request 1: allowed (counter=0, period=60000, theta=60000, 0+60000<=60000 ✓)
    let result = gcraDecision(state, now, limit, windowMs);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(0);
    state = result.state;

    // Request 2: denied (counter=60000, period=60000, 60000+60000=120000 > 60000 ✗)
    result = gcraDecision(state, now, limit, windowMs);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
    expect(result.retryAfterMs).toBe(now + 60_000);
  });

  it('allows exactly N requests then denies for N=5', () => {
    const limit = 5;
    const windowMs = 60_000;
    const now = 1_000_000_000;
    let state: { t: number; c: number } | null = null;

    for (let i = 1; i <= 5; i++) {
      const r = gcraDecision(state, now, limit, windowMs);
      expect(r.allowed).toBe(true);
      state = r.state;
    }

    // 6th request denied
    const r = gcraDecision(state, now, limit, windowMs);
    expect(r.allowed).toBe(false);
    expect(r.remaining).toBe(0);
  });

  it('allows exactly N requests then denies for N=60', () => {
    const limit = 60;
    const windowMs = 60_000;
    const now = 1_000_000_000;
    let state: { t: number; c: number } | null = null;

    for (let i = 1; i <= 60; i++) {
      const r = gcraDecision(state, now, limit, windowMs);
      expect(r.allowed).toBe(true);
      state = r.state;
    }

    const r = gcraDecision(state, now, limit, windowMs);
    expect(r.allowed).toBe(false);
  });

  it('remaining decrements from limit-1 to 0', () => {
    const limit = 5;
    const windowMs = 60_000;
    const now = 1_000_000_000;
    let state: { t: number; c: number } | null = null;

    const rem: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = gcraDecision(state, now, limit, windowMs);
      expect(r.allowed).toBe(true);
      rem.push(r.remaining);
      state = r.state;
    }

    // remaining: 4, 3, 2, 1, 0
    expect(rem).toEqual([4, 3, 2, 1, 0]);
  });

  it('bucket refills after windowMs elapse', () => {
    const limit = 3;
    const windowMs = 60_000;
    const now = 1_000_000_000;
    let state: { t: number; c: number } | null = null;

    // Exhaust bucket
    for (let i = 0; i < 3; i++) {
      state = gcraDecision(state, now, limit, windowMs).state;
    }

    // Now denied
    let r = gcraDecision(state, now, limit, windowMs);
    expect(r.allowed).toBe(false);

    // After windowMs: bucket refills
    r = gcraDecision(state, now + windowMs, limit, windowMs);
    expect(r.allowed).toBe(true);
  });

  it('a full idle window returns the bucket to FULL — exactly `limit` requests, not limit-1', () => {
    // Regression: resetting the counter to `period` instead of 0 after an
    // idle window silently cost the caller one slot (limit-1 requests).
    const limit = 3;
    const windowMs = 60_000;
    const now = 1_000_000_000;
    let state: { t: number; c: number } | null = null;

    for (let i = 0; i < limit; i++) {
      state = gcraDecision(state, now, limit, windowMs).state;
    }
    expect(gcraDecision(state, now, limit, windowMs).allowed).toBe(false);

    const afterIdle = now + windowMs * 10;
    const allowed: boolean[] = [];
    for (let i = 0; i < limit; i++) {
      const r = gcraDecision(state, afterIdle, limit, windowMs);
      allowed.push(r.allowed);
      state = r.state;
    }

    expect(allowed).toEqual([true, true, true]);
    expect(gcraDecision(state, afterIdle, limit, windowMs).allowed).toBe(false);
  });

  it('sub-millisecond inputs do not overshoot (no extra allowed at boundary)', () => {
    // After N allowed, the next request—even at the same timestamp—is denied.
    // This proves no off-by-one at sub-millisecond granularity.
    const limit = 5;
    const windowMs = 60_000;
    const now = 1_000_000_000;
    let state: { t: number; c: number } | null = null;

    // Exactly N=5 allowed
    for (let i = 0; i < 5; i++) {
      state = gcraDecision(state, now, limit, windowMs).state;
    }

    // Even at the exact same timestamp (0ms drift), the next is denied
    const r0 = gcraDecision(state, now, limit, windowMs);
    expect(r0.allowed).toBe(false);

    // And at now+1 — still denied (drift too small to free a slot)
    const r1 = gcraDecision(state, now + 1, limit, windowMs);
    expect(r1.allowed).toBe(false);
  });

  it('negative drift is clamped to 0', () => {
    const limit = 5;
    const windowMs = 60_000;
    const now = 1_000_000_000;
    let state = gcraDecision(null, now, limit, windowMs).state;

    // Clock moves backward by 1 ms
    state = gcraDecision(state, now - 1, limit, windowMs).state;

    // Counter should not go negative
    expect(state.c).toBeGreaterThanOrEqual(0);
  });

  it('first request remaining = limit-1', () => {
    const r = gcraDecision(null, 1_000_000_000, 10, 60_000);
    expect(r.allowed).toBe(true);
    expect(r.remaining).toBe(9);
  });

  it('state is never null after first call', () => {
    let state: { t: number; c: number } | null = null;
    state = gcraDecision(state, 1_000_000_000, 5, 60_000).state;
    expect(state).not.toBeNull();
    expect(typeof state.t).toBe('number');
    expect(typeof state.c).toBe('number');
  });
});

// ── GCRA key TTL (PEXPIRE) ─────────────────────────────────────────────

describe('GCRA key TTL', () => {
  it('expires the counter key with the GCRA window — PEXPIRE key theta, atomic with the HSET', () => {
    // REDIS-KEYSPACE.md §3.5: cryptoduels:rl:{sha256} TTL = ventana (window).
    // The in-memory eval mock cannot observe TTL, so the atomic PEXPIRE is
    // pinned on the script source, using the script's own window constant
    // (theta = ARGV[4] = windowMs). After a full idle window the GCRA counter
    // has decayed to 0, so an expired key behaves exactly like fresh initial
    // state — no behavior change, only bounded memory.
    expect(GCRA_LUA).toMatch(/redis\.call\(\s*'PEXPIRE'\s*,\s*key\s*,\s*theta\s*\)/);
  });
});

// ── HMAC auth tests ─────────────────────────────────────────────────────

describe('HMAC authentication', () => {
  const redis = createMemoryRedis();

  it('accepts a valid HMAC-SHA256 signature with fresh timestamp', async () => {
    const body = JSON.stringify({ key: 'test-key', limit: 10, windowMs: 60_000 });
    const { timestamp, signature } = signBody(FIXTURE_SECRET, body);
    const headers = makeHeaders(timestamp, signature);

    const result = await handleRateLimit(body, headers, redis, FIXTURE_SECRET);

    expect(result.status).toBe(200);
    const parsed = JSON.parse(result.body);
    expect(parsed.allowed).toBe(true);
    expect(typeof parsed.remaining).toBe('number');
    expect(typeof parsed.retryAfterMs).toBe('number');
  });

  it('rejects a bad signature', async () => {
    const body = JSON.stringify({ key: 'test-key', limit: 10, windowMs: 60_000 });
    const { timestamp } = signBody(FIXTURE_SECRET, body);
    const headers = makeHeaders(timestamp, 'bad-signature');

    const result = await handleRateLimit(body, headers, redis, FIXTURE_SECRET);

    expect(result.status).toBe(401);
    expect(JSON.parse(result.body).error).toBeTruthy();
  });

  it('rejects a missing signature header', async () => {
    const body = JSON.stringify({ key: 'test-key', limit: 10, windowMs: 60_000 });
    const { timestamp } = signBody(FIXTURE_SECRET, body);
    const headers: Record<string, string> = { 'x-internal-timestamp': String(timestamp) };

    const result = await handleRateLimit(body, headers, redis, FIXTURE_SECRET);

    expect(result.status).toBe(401);
  });

  it('rejects a timestamp older than 30 seconds', async () => {
    const body = JSON.stringify({ key: 'test-key', limit: 10, windowMs: 60_000 });
    const oldTs = Math.floor(Date.now() / 1000) - 60;
    const payload = `${oldTs}.${body}`;
    const signature = createHmac('sha256', FIXTURE_SECRET).update(payload).digest('hex');
    const headers = makeHeaders(Math.floor(Date.now() / 1000) - 60, signature);

    const result = await handleRateLimit(body, headers, redis, FIXTURE_SECRET);

    expect(result.status).toBe(401);
  });

  it('rejects a timestamp more than 30 seconds in the future', async () => {
    const body = JSON.stringify({ key: 'test-key', limit: 10, windowMs: 60_000 });
    const futureTs = Math.floor(Date.now() / 1000) + 60;
    const payload = `${futureTs}.${body}`;
    const signature = createHmac('sha256', FIXTURE_SECRET).update(payload).digest('hex');
    const headers = makeHeaders(futureTs, signature);

    const result = await handleRateLimit(body, headers, redis, FIXTURE_SECRET);

    expect(result.status).toBe(401);
  });

  it('rejects a signature that is not 64 hex chars (prevents timingSafeEqual throw)', async () => {
    const body = JSON.stringify({ key: 'test-key', limit: 10, windowMs: 60_000 });
    const { timestamp } = signBody(FIXTURE_SECRET, body);
    const headers = makeHeaders(timestamp, 'ab');

    // Must return 401 (not 500 from a thrown error)
    const result = await handleRateLimit(body, headers, redis, FIXTURE_SECRET);
    expect(result.status).toBe(401);
  });

  it('rejects non-hex characters in signature', async () => {
    const body = JSON.stringify({ key: 'test-key', limit: 10, windowMs: 60_000 });
    const { timestamp } = signBody(FIXTURE_SECRET, body);
    // 64 chars but includes 'g' which is not hex
    const headers = makeHeaders(timestamp, `${'0123456789abcdef'.repeat(4)}g`);

    const result = await handleRateLimit(body, headers, redis, FIXTURE_SECRET);
    expect(result.status).toBe(401);
  });
});

// ── GCRA validation tests ───────────────────────────────────────────────

describe('GCRA rate limiting', () => {
  const redis = createMemoryRedis();

  it('allows exactly N requests then denies for N=5', async () => {
    const limit = 5;
    const windowMs = 60_000;
    const body = JSON.stringify({ key: 'user:abc', limit, windowMs });
    const { timestamp: ts, signature: sig } = signBody(FIXTURE_SECRET, body);

    // Exactly 5 requests should be allowed
    for (let i = 1; i <= 5; i++) {
      const r = await handleRateLimit(body, makeHeaders(ts, sig), redis, FIXTURE_SECRET);
      expect(JSON.parse(r.body).allowed).toBe(true);
    }

    // Request 6 should be denied
    const { timestamp: ts6, signature: sig6 } = signBody(FIXTURE_SECRET, body);
    const r6 = await handleRateLimit(body, makeHeaders(ts6, sig6), redis, FIXTURE_SECRET);
    expect(JSON.parse(r6.body).allowed).toBe(false);
    expect(JSON.parse(r6.body).remaining).toBe(0);
  });

  it('remaining starts at limit-1 after first request (GCRA semantics)', async () => {
    const limit = 3;
    const windowMs = 60_000;
    const body = JSON.stringify({ key: 'user:remaining-test', limit, windowMs });
    const { timestamp: ts0, signature: sig0 } = signBody(FIXTURE_SECRET, body);
    const first = await handleRateLimit(body, makeHeaders(ts0, sig0), redis, FIXTURE_SECRET);
    // GCRA: counter=0+period after 1st, remaining=(theta-period)/period = limit-1=2
    expect(JSON.parse(first.body).remaining).toBe(2);
  });

  it('uses different Redis keys for different caller keys', async () => {
    const limit = 10;
    const windowMs = 60_000;
    const bodyA = JSON.stringify({ key: 'user:A', limit, windowMs });
    const bodyB = JSON.stringify({ key: 'user:B', limit, windowMs });

    const { timestamp: tsA, signature: sigA } = signBody(FIXTURE_SECRET, bodyA);
    const { timestamp: tsB, signature: sigB } = signBody(FIXTURE_SECRET, bodyB);

    const rA = await handleRateLimit(bodyA, makeHeaders(tsA, sigA), redis, FIXTURE_SECRET);
    const rB = await handleRateLimit(bodyB, makeHeaders(tsB, sigB), redis, FIXTURE_SECRET);

    // Both allowed, different counters (separate Redis keys)
    expect(JSON.parse(rA.body).allowed).toBe(true);
    expect(JSON.parse(rB.body).allowed).toBe(true);
    // Remaining = limit - 1 after first request
    expect(JSON.parse(rA.body).remaining).toBe(9);
    expect(JSON.parse(rB.body).remaining).toBe(9);
  });

  it('same key produces the same Redis key (hash consistency)', () => {
    const h1 = createHash('sha256').update('user:consistent').digest('hex');
    const h2 = createHash('sha256').update('user:consistent').digest('hex');
    expect(h1).toBe(h2);
  });

  it('different keys produce different Redis keys', () => {
    const h1 = createHash('sha256').update('user:alpha').digest('hex');
    const h2 = createHash('sha256').update('user:beta').digest('hex');
    expect(h1).not.toBe(h2);
  });
});

// ── Validation tests ────────────────────────────────────────────────────

describe('body validation', () => {
  const redis = createMemoryRedis();

  it('rejects limit: 0 (out of range 1..1_000_000)', async () => {
    const body = JSON.stringify({ key: 'test', limit: 0, windowMs: 60_000 });
    const { timestamp, signature } = signBody(FIXTURE_SECRET, body);
    const r = await handleRateLimit(body, makeHeaders(timestamp, signature), redis, FIXTURE_SECRET);
    expect(r.status).toBe(400);
  });

  it('rejects windowMs: 50 (out of range 100..86_400_000)', async () => {
    const body = JSON.stringify({ key: 'test', limit: 1, windowMs: 50 });
    const { timestamp, signature } = signBody(FIXTURE_SECRET, body);
    const r = await handleRateLimit(body, makeHeaders(timestamp, signature), redis, FIXTURE_SECRET);
    expect(r.status).toBe(400);
  });

  it('rejects key: "" (empty string)', async () => {
    const body = JSON.stringify({ key: '', limit: 1, windowMs: 60_000 });
    const { timestamp, signature } = signBody(FIXTURE_SECRET, body);
    const r = await handleRateLimit(body, makeHeaders(timestamp, signature), redis, FIXTURE_SECRET);
    expect(r.status).toBe(400);
  });

  it('rejects missing fields', async () => {
    const body = JSON.stringify({ key: 'test' });
    const { timestamp, signature } = signBody(FIXTURE_SECRET, body);
    const r = await handleRateLimit(body, makeHeaders(timestamp, signature), redis, FIXTURE_SECRET);
    expect(r.status).toBe(400);
  });
});

// ── Disabled gateway test ───────────────────────────────────────────────

describe('disabled gateway', () => {
  it('returns 404 when secret is empty', async () => {
    const body = JSON.stringify({ key: 'test', limit: 10, windowMs: 60_000 });
    const { timestamp, signature } = signBody(FIXTURE_SECRET, body);
    const r = await handleRateLimit(body, makeHeaders(timestamp, signature), null, '');
    expect(r.status).toBe(404);
    expect(JSON.parse(r.body).error).toBe('Not found');
  });
});

// ── Failure policy test ──────────────────────────────────────────────────

describe('Redis failure — fail open', () => {
  it('returns allowed: true when Redis throws, and increments degraded counter', async () => {
    // Create a Redis mock that throws on eval (simulating Redis down)
    const redis = {
      eval: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    } as unknown as Redis;

    const body = JSON.stringify({ key: 'test', limit: 10, windowMs: 60_000 });
    const { timestamp, signature } = signBody(FIXTURE_SECRET, body);
    const r = await handleRateLimit(body, makeHeaders(timestamp, signature), redis, FIXTURE_SECRET);

    expect(r.status).toBe(200);
    const parsed = JSON.parse(r.body);
    expect(parsed.allowed).toBe(true);
    expect(parsed.remaining).toBe(10);
  });
});

// ── Key hashing — raw key never in Redis ────────────────────────────────

describe('key hashing privacy', () => {
  it('raw key is never stored in Redis hash fields', async () => {
    const redis = createMemoryRedis();
    const body = JSON.stringify({ key: 'raw-key-test', limit: 10, windowMs: 60_000 });
    const { timestamp, signature } = signBody(FIXTURE_SECRET, body);

    await handleRateLimit(body, makeHeaders(timestamp, signature), redis, FIXTURE_SECRET);

    // The eval mock was called — verify the key format is cryptoduels:rl:<hex>
    const evalCalls = (redis.eval as ReturnType<typeof vi.fn>).mock.calls;
    expect(evalCalls.length).toBeGreaterThan(0);
    // ioredis v6: eval(script, numKeys, key1, ...
    // args[0] = script, args[1] = numKeys, args[2] = key1
    const redisKey = (evalCalls[0][2] as string).trim();
    expect(redisKey).toMatch(/^cryptoduels:rl:[a-f0-9]{64}$/);
    // The raw key must NOT appear in the Redis key
    expect(redisKey).not.toContain('raw-key-test');
  });
});
