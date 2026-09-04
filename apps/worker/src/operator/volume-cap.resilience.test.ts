/**
 * RED tests for volume cap atomic Lua script (F3 — G3).
 *
 * Tests describe DESIRED behavior: INCR+EXPIRE via eval (atomic Lua),
 * eliminating the window where INCR exists without TTL.
 * Current code uses separate incr() + expire() — these tests FAIL.
 *
 * E3 is a regression test that MUST PASS (existing behavior preserved).
 */

import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockRedis } from '../testing/mock-redis-store.js';
import { VolumeCap } from './volume-cap.js';

const COUNTER_KEY = 'cryptoduels:operator:createDuel:count';

// ── Setup / Teardown ────────────────────────────────────────────────

let redis: Redis;
let cap: VolumeCap;
let incrSpy: ReturnType<typeof vi.fn>;
let expireSpy: ReturnType<typeof vi.fn>;
let evalSpy: ReturnType<typeof vi.fn>;
let mockRedis: ReturnType<typeof createMockRedis>;

beforeEach(async () => {
  mockRedis = createMockRedis();
  redis = mockRedis as unknown as Redis;
  await redis.flushall();
  incrSpy = mockRedis.incr;
  expireSpy = mockRedis.expire;
  evalSpy = mockRedis.eval;
  cap = new VolumeCap(redis);
});

afterEach(() => {
  vi.clearAllMocks();
});

// ═══════════════════════════════════════════════════════════════════
// E1. Atomic INCR+EXPIRE — single Redis eval call
// ═══════════════════════════════════════════════════════════════════

describe('E1 — atomic INCR+EXPIRE via single eval call', () => {
  it('checkAndIncrement calls eval exactly once', async () => {
    await cap.checkAndIncrement();

    // RED (HOY): eval is never called — code uses separate incr() + expire()
    // GREEN: code uses redis.eval(luaScript) for atomic INCR+EXPIRE
    expect(evalSpy).toHaveBeenCalledTimes(1);
  });

  it('checkAndIncrement does NOT call incr or expire separately', async () => {
    await cap.checkAndIncrement();

    // RED (HOY): incr is called 1 time, expire is called 1 time — passes today
    // GREEN: incr and expire are never called directly — atomicity via Lua
    expect(incrSpy).not.toHaveBeenCalled();
    expect(expireSpy).not.toHaveBeenCalled();
  });
});

// ═══════════════════════════════════════════════════════════════════
// E2. Eval script contains both INCR and EXPIRE/TTL — atomic
// ═══════════════════════════════════════════════════════════════════

describe('E2 — eval script is atomic (contains INCR + EXPIRE)', () => {
  it('eval script includes INCR command', async () => {
    await cap.checkAndIncrement();

    // RED (HOY): eval is never called, so this fails
    // GREEN: eval is called with a Lua script containing INCR
    const evalArgs = evalSpy.mock.calls[0];
    expect(evalArgs).toBeDefined();
    const script = String(evalArgs[0]);
    expect(script).toContain('INCR');
  });

  it('eval script includes EXPIRE or TTL-setting logic', async () => {
    await cap.checkAndIncrement();

    // RED (HOY): eval is never called
    // GREEN: the Lua script must also set TTL to prevent key-without-expiry
    const evalArgs = evalSpy.mock.calls[0];
    expect(evalArgs).toBeDefined();
    const script = String(evalArgs[0]);
    // Redis Lua uses EXPIRE or PEXPIRE; allow either
    const hasExpire = /EXPIRE|PEXPIRE|ttl/i.test(script);
    expect(hasExpire).toBe(true);
  });

  it('eval mock simulates INCR+TTL so downstream logic works', async () => {
    // For the rest of the flow to work, the mock must actually perform
    // the incr+expire that the Lua script would do atomically.
    // This test verifies the mock bridge is correct.
    evalSpy.mockImplementation(async (script: string, _keys: string[], ...args: unknown[]) => {
      // Simulate atomic INCR+EXPIRE that Lua would execute
      const result = await mockRedis._store.strings.get(COUNTER_KEY);
      const next = Number(result ?? '0') + 1;
      mockRedis._store.strings.set(COUNTER_KEY, String(next));
      if (next === 1) {
        const ttl = Number(args[0] ?? 3600);
        mockRedis._store.ttls.set(COUNTER_KEY, ttl);
      }
      return next;
    });

    const result = await cap.checkAndIncrement();
    expect(result).toHaveProperty('allowed', true);

    const ttl = await redis.ttl(COUNTER_KEY);
    expect(ttl).toBeGreaterThan(0);
  });

  it('crash window: if eval fails, key must NOT exist without TTL', async () => {
    // Simulate Redis connection loss during eval — nothing is written
    evalSpy.mockRejectedValue(new Error('ECONNRESET'));

    await expect(cap.checkAndIncrement()).rejects.toThrow('ECONNRESET');

    // With atomic Lua: if eval fails, neither INCR nor EXPIRE ran.
    // The key must not exist (ttl returns -2 for missing keys).
    const ttl = await redis.ttl(COUNTER_KEY);
    expect(ttl).toBe(-2);

    // RED (HOY with separate incr+expire): if incr() succeeds but expire()
    // fails, key exists with ttl = -1 (no expiry). That is the crash window.
    // GREEN (Lua eval): eval is atomic — failure means no write at all.
  });
});

// ═══════════════════════════════════════════════════════════════════
// E3. In-memory fallback when REDIS_URL missing (regression #4193)
// ═══════════════════════════════════════════════════════════════════

describe('E3 — in-memory fallback regression', () => {
  it('VolumeCap works without Redis connection', async () => {
    // Regression test for bug #4193.
    // VolumeCap gracefully degrades to in-memory counting
    // when REDIS_URL is not available.
    // This test MUST PASS — it's a regression guard.

    const inMemoryRedis = {
      incr: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
      eval: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
      get: vi.fn().mockResolvedValue(null),
      ttl: vi.fn().mockResolvedValue(-2),
    } as unknown as import('ioredis').Redis;

    const fallbackCap = new VolumeCap(inMemoryRedis);

    // checkAndIncrement should handle Redis failure gracefully
    const result = await fallbackCap.checkAndIncrement();
    expect(result).toHaveProperty('allowed');
  });
});
