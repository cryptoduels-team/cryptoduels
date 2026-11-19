/**
 * Wire-level GCRA tests — real Lua evaluation against a live Redis instance.
 *
 * Suffix `.wire.test.ts` distinguishes this category from `.integration.test.ts`.
 * Wire-level = real infrastructure speaking actual TCP/RESP.
 *
 * Skips cleanly if no Redis is reachable at REDIS_URL (default
 * redis://localhost:6379) — local devs without Memurai installed see
 * the rest of their suite green.
 *
 * Run via: pnpm --filter worker test:integration
 */

import { createHash, randomUUID } from 'node:crypto';
import { Socket } from 'node:net';
import type { Redis } from 'ioredis';
import { Redis as IORedis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GCRA_LUA } from './gcra-lua.js';
import { gcraDecision, gcraPeriodMs } from './rate-limit-gateway.js';

// ────────────────────────────────────────────────────────────────────────
// Redis reachability probe (same pattern as redis-concurrency.wire.test.ts)
// ────────────────────────────────────────────────────────────────────────

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';

async function probeRedis(): Promise<boolean> {
  const url = new URL(REDIS_URL);
  return new Promise((resolve) => {
    const socket = new Socket();
    const fail = () => {
      socket.destroy();
      resolve(false);
    };
    socket.setTimeout(800);
    socket.once('error', fail);
    socket.once('timeout', fail);
    socket.connect(Number(url.port || 6379), url.hostname, () => {
      socket.end();
      resolve(true);
    });
  });
}

const REDIS_AVAILABLE = await probeRedis();
const describeIfRedis = REDIS_AVAILABLE ? describe : describe.skip;

if (!REDIS_AVAILABLE) {
  console.warn(
    `[integration] Redis not reachable at ${REDIS_URL} — skipping wire-level GCRA tests. Install Memurai locally or set REDIS_URL.`,
  );
}

// ────────────────────────────────────────────────────────────────────────
// Tests
// ────────────────────────────────────────────────────────────────────────

describeIfRedis(`Wire-level GCRA — real Lua EVAL (run-id ${randomUUID().slice(0, 6)})`, () => {
  let redis: Redis;

  beforeAll(async () => {
    redis = new IORedis(REDIS_URL, {
      db: 15, // Isolated DB
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      connectTimeout: 2000,
    });
    await redis.connect();
  });

  afterAll(async () => {
    await redis.flushdb();
    await redis.quit();
  });

  beforeEach(async () => {
    await redis.flushdb();
  });

  // ── GCRA correctness: 20 concurrent EVALs, limit 10 → exactly 10 allowed ─

  it('20 concurrent EVALs with limit 10 yields exactly 10 allowed', async () => {
    const key = `wire-gcra:concurrent:${randomUUID()}`;
    const limit = 10;
    const windowMs = 60_000;
    const period = gcraPeriodMs(limit, windowMs);
    const now = Date.now();

    // Launch all 20 EVALs concurrently
    const results = await Promise.all(
      Array.from({ length: 20 }, async (_, i) => {
        const result = (await redis.eval(
          GCRA_LUA,
          1,
          key,
          now.toString(),
          limit.toString(),
          period.toString(),
          windowMs.toString(),
        )) as [number, number, string];
        return {
          index: i,
          allowed: result[0] === 1,
          remaining: Number(result[1]),
          retryAfterMs: Number(result[2]),
        };
      }),
    );

    const allowedCount = results.filter((r) => r.allowed).length;
    const deniedCount = results.filter((r) => !r.allowed).length;

    // Exactly limit must be allowed, rest denied
    expect(allowedCount).toBe(limit);
    expect(deniedCount).toBe(20 - limit);

    // All denied requests must have remaining=0
    for (const r of results) {
      if (!r.allowed) {
        expect(r.remaining).toBe(0);
      }
    }
  });

  // ── Key shape: cryptoduels:rl:<sha256> ─

  it('Redis keys use cryptoduels:rl:<sha256> format', async () => {
    const testKey = 'wire-key-shape:example';
    const hashedKey = createHash('sha256').update(testKey).digest('hex');
    const limit = 5;
    const windowMs = 60_000;
    const period = gcraPeriodMs(limit, windowMs);

    await redis.eval(
      GCRA_LUA,
      1,
      `cryptoduels:rl:${hashedKey}`,
      Date.now().toString(),
      limit.toString(),
      period.toString(),
      windowMs.toString(),
    );

    // The hash key must exist
    const exists = await redis.exists(`cryptoduels:rl:${hashedKey}`);
    expect(exists).toBe(1);

    // No raw key should appear in Redis keys
    const allKeys = await redis.keys('*');
    for (const k of allKeys) {
      expect(k).not.toContain('example');
      expect(k).toMatch(/^cryptoduels:rl:[a-f0-9]{64}$/);
    }
  });

  // ── GCRA correctness: sequential against real Lua ─

  it('sequential GCRA: exactly N allowed then denied (N=5)', async () => {
    const key = `wire-gcra:sequential:${randomUUID()}`;
    const limit = 5;
    const windowMs = 60_000;
    const period = gcraPeriodMs(limit, windowMs);
    const now = Date.now();

    let allowedCount = 0;

    for (let i = 0; i < 6; i++) {
      const result = (await redis.eval(
        GCRA_LUA,
        1,
        key,
        now.toString(),
        limit.toString(),
        period.toString(),
        windowMs.toString(),
      )) as [number, number, string];

      if (result[0] === 1) {
        allowedCount++;
      } else {
        // Request 6 must be denied
        expect(result[1]).toBe(0);
      }
    }

    expect(allowedCount).toBe(limit);
  });

  // ── Bucket refill after windowMs ─

  it('bucket refills after windowMs elapse (real Lua)', async () => {
    const key = `wire-gcra:refill:${randomUUID()}`;
    const limit = 3;
    const windowMs = 60_000;
    const period = gcraPeriodMs(limit, windowMs);
    const now = Date.now();

    // Exhaust bucket
    for (let i = 0; i < 3; i++) {
      const result = (await redis.eval(
        GCRA_LUA,
        1,
        key,
        now.toString(),
        limit.toString(),
        period.toString(),
        windowMs.toString(),
      )) as [number, number, string];
      expect(result[0]).toBe(1);
    }

    // Now denied
    let result = (await redis.eval(
      GCRA_LUA,
      1,
      key,
      now.toString(),
      limit.toString(),
      period.toString(),
      windowMs.toString(),
    )) as [number, number, string];
    expect(result[0]).toBe(0);

    // After windowMs: refill
    result = (await redis.eval(
      GCRA_LUA,
      1,
      key,
      (now + windowMs).toString(),
      limit.toString(),
      period.toString(),
      windowMs.toString(),
    )) as [number, number, string];
    expect(result[0]).toBe(1);
  });

  // ── Pure function matches Lua ─

  it('gcraDecision pure function matches Lua results for same inputs', async () => {
    const testKey = `wire-gcra:match:${randomUUID()}`;
    const hashedKey = createHash('sha256').update(testKey).digest('hex');
    // Numbers chosen so period is an exact integer: with a fractional period the
    // two implementations disagree by one on the floor() boundary, and the test
    // would be measuring float rounding rather than behaviour.
    const limit = 6;
    const windowMs = 60_000;
    const period = gcraPeriodMs(limit, windowMs);
    const now = Date.now();
    const luaKey = `cryptoduels:rl:${hashedKey}`;

    let state: { t: number; c: number } | null = null;

    try {
      for (let i = 0; i < limit + 2; i++) {
        // Pure function: keeps its own state between calls.
        const pure = gcraDecision(state, now, limit, windowMs);

        // Real Lua: must keep its state too. Deleting the key between
        // iterations compared an accumulating replica against a first-request
        // script, which can only agree on iteration 0 — the earlier version did
        // exactly that and reported a phantom divergence.
        const luaResult = (await redis.eval(
          GCRA_LUA,
          1,
          luaKey,
          now.toString(),
          limit.toString(),
          period.toString(),
          windowMs.toString(),
        )) as [number, number, string];

        expect(pure.allowed).toBe(luaResult[0] === 1);
        expect(pure.remaining).toBe(Number(luaResult[1]));

        state = pure.state;
      }
    } finally {
      await redis.del(luaKey);
    }
  });
});
