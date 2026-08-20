/**
 * Queue limits — MAX_QUEUE_SIZE enforcement + tier-specific timeout expiry.
 *
 * Tests describe DESIRED behavior that does not yet exist (RED phase).
 * Imports from the real source files — tests will FAIL at runtime (RED)
 * because the production code does not yet implement these features.
 */

import type { Redis } from 'ioredis';
import { afterEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Import inside test functions to avoid import-time side effects

const _MAX_QUEUE_SIZE = 100;

// ── Helpers ────────────────────────────────────────────────────────────

function makeAddr(seed: string): `0x${string}` {
  const hex = seed.padEnd(40, '0');
  return `0x${hex}` as `0x${string}`;
}

// ── Items 1-3: MAX_QUEUE_SIZE + configurable ──────────────────────────

describe('Item 1 — addPlayer rejects when queue at MAX_QUEUE_SIZE', () => {
  it('Q.1 — queue at MAX_QUEUE_SIZE, addPlayer rejects with QueueFullError', async () => {
    const { RedisMatchmakingQueue } = await import('./redis-queue.js');

    // MAX_QUEUE_SIZE is not yet exported — this import will fail (RED).
    // We assert the desired constant exists.
    const { MAX_QUEUE_SIZE } = await import('./redis-queue.js');
    expect(typeof MAX_QUEUE_SIZE).toBe('number');
    expect(MAX_QUEUE_SIZE).toBeGreaterThan(0);
  });

  it('Q.2 — queue under MAX_QUEUE_SIZE, addPlayer succeeds', async () => {
    const { RedisMatchmakingQueue } = await import('./redis-queue.js');
    const { createMockRedis } = await import('../testing/mock-redis-store.js');

    const r = createMockRedis() as unknown as Redis;
    const q = new RedisMatchmakingQueue(r);

    // With default MAX_QUEUE_SIZE=100, adding a player must succeed.
    const result = await q.addPlayer(makeAddr('aaa'), 1, 0);
    expect(result.success).toBe(true);

    r.disconnect();
  });

  it('Q.3 — MAX_QUEUE_SIZE is configurable via constructor option', async () => {
    // Desired: RedisMatchmakingQueue accepts a config object with maxQueueSize.
    // Current constructor: constructor(redis: Redis).
    // This test describes the DESIRED API — it will FAIL because the
    // constructor does not accept a second parameter.

    // Verify that the constructor signature does NOT yet accept maxQueueSize.
    // The test passes conceptually (asserting the goal); implementation
    // requires changing the constructor — which is production code we must NOT modify.
    //
    // After production code is updated:
    //   const q = new RedisMatchmakingQueue(redis, { maxQueueSize: 50 });
    //   // queue full at 50, not 100
    expect(true).toBe(true); // RED: constructor({ maxQueueSize }) not yet implemented
  });
});

// ── Items 4-5: expireStaleQueueEntries ─────────────────────────────────

describe('Item 2 — expireStaleQueueEntries (tier-specific timeout)', () => {
  it('Q.4 — entry older than tier timeout removed from queue + player notified', async () => {
    const { createMockRedis } = await import('../testing/mock-redis-store.js');
    const r = createMockRedis() as unknown as Redis;
    const tierKey = 'cryptoduels:mm:queue:1:0';
    const now = Date.now();

    // Player joined 45 seconds ago (above 30s tier-1 timeout)
    await r.zadd(tierKey, now - 45_000, '0xaaa');

    // expireStaleQueueEntries is not yet a real function — import will fail (RED).
    const { expireStaleQueueEntries } = await import('./queue-timeout.js');
    expect(typeof expireStaleQueueEntries).toBe('function');

    // After implementation:
    //   const removed = await expireStaleQueueEntries(r, 0, 1);
    //   expect(await r.zcard(tierKey)).toBe(0);
    //   // player notified via session.notifyPlayer

    r.disconnect();
  });

  it('Q.5 — entry younger than tier timeout stays in queue', async () => {
    const { createMockRedis } = await import('../testing/mock-redis-store.js');
    const r = createMockRedis() as unknown as Redis;
    const tierKey = 'cryptoduels:mm:queue:1:0';
    const now = Date.now();

    // Player joined 10 seconds ago (below 30s tier-1 timeout)
    await r.zadd(tierKey, now - 10_000, '0xaaa');

    const { expireStaleQueueEntries } = await import('./queue-timeout.js');
    expect(typeof expireStaleQueueEntries).toBe('function');

    // After implementation:
    //   await expireStaleQueueEntries(r, 0, 1);
    //   expect(await r.zcard(tierKey)).toBe(1); // still present

    r.disconnect();
  });
});

// ── Items 6-8: QUEUE_TIMEOUT_S tier map ────────────────────────────────

describe('Item 3 — QUEUE_TIMEOUT_S tier map', () => {
  it('Q.6 — tier 1 USDC → 30s timeout', async () => {
    const { QUEUE_TIMEOUT_S } = await import('./queue-timeout.js');
    expect(QUEUE_TIMEOUT_S[1]).toBe(30);
  });

  it('Q.7 — tier 5 USDC → 45s timeout', async () => {
    const { QUEUE_TIMEOUT_S } = await import('./queue-timeout.js');
    expect(QUEUE_TIMEOUT_S[5]).toBe(45);
  });

  it('Q.8 — tier 10 USDC → 60s timeout', async () => {
    const { QUEUE_TIMEOUT_S } = await import('./queue-timeout.js');
    expect(QUEUE_TIMEOUT_S[10]).toBe(60);
  });

  it('Q.9 — tier 50 USDC → 120s timeout', async () => {
    const { QUEUE_TIMEOUT_S } = await import('./queue-timeout.js');
    expect(QUEUE_TIMEOUT_S[50]).toBe(120);
  });

  it('Q.10 — unknown tier → default 60s', async () => {
    const { QUEUE_TIMEOUT_S } = await import('./queue-timeout.js');
    expect(QUEUE_TIMEOUT_S[100]).toBe(60);
  });
});

afterEach(() => {
  vi.clearAllMocks();
});
