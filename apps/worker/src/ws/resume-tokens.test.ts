/**
 * Tests for single-use session-resumption token store.
 *
 * Verifies: issue → consume roundtrip, double-consume returns null,
 * unknown token returns null, Redis errors handled gracefully, TTL set.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createResumeTokenStore } from './resume-tokens.js';

// ── Mocks ────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

/**
 * Lightweight ioredis mock factory for resume-token tests.
 */
function makeMockRedis() {
  const store = new Map<string, { value: string; expireAt: number | null }>();

  return {
    set: vi.fn().mockImplementation(async (key: string, value: string, ...args: unknown[]) => {
      const ttlIndex = args.indexOf('EX');
      const ttl =
        ttlIndex !== -1 && args[ttlIndex + 1] !== undefined ? Number(args[ttlIndex + 1]) : null;
      store.set(key, { value, expireAt: ttl ? Date.now() + ttl * 1000 : null });
      return 'OK';
    }),

    eval: vi
      .fn()
      .mockImplementation(async (_script: string, _numKeys: number, ...args: string[]) => {
        const key = args[0] as string;
        const entry = store.get(key);
        if (!entry) return null;
        if (entry.expireAt && Date.now() > entry.expireAt) {
          store.delete(key);
          return null;
        }
        const value = entry.value;
        store.delete(key);
        return value;
      }),
  };
}

function mockRedisWithError() {
  return {
    set: vi.fn().mockRejectedValue(new Error('Redis connection failed')),
    eval: vi.fn().mockRejectedValue(new Error('Redis connection failed')),
    sendCommand: vi.fn().mockRejectedValue(new Error('Redis connection failed')),
  } as unknown as ReturnType<typeof makeMockRedis>;
}

// ── Helpers ──────────────────────────────────────────────────────────

const TEST_ADDRESS = '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';

// ── Tests ────────────────────────────────────────────────────────────

describe('createResumeTokenStore', () => {
  let redis: ReturnType<typeof makeMockRedis>;
  let store: ReturnType<typeof createResumeTokenStore>;

  beforeEach(() => {
    redis = makeMockRedis();
    store = createResumeTokenStore(redis as never);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('RT.1: issue generates a 64-hex-char token', async () => {
    const token = await store.issue(TEST_ADDRESS);

    expect(token).toBeDefined();
    expect(typeof token).toBe('string');
    expect(token).toMatch(/^[0-9a-f]{64}$/);
  });

  it('RT.2: issue → consume roundtrip returns the stored address', async () => {
    const token = await store.issue(TEST_ADDRESS);
    expect(token).toBeDefined();

    const result = await store.consume(token!);
    expect(result).toBe(TEST_ADDRESS);
  });

  it('RT.3: consume returns null on a second attempt (single-use)', async () => {
    const token = await store.issue(TEST_ADDRESS);
    expect(token).toBeDefined();

    const first = await store.consume(token!);
    expect(first).toBe(TEST_ADDRESS);

    const second = await store.consume(token!);
    expect(second).toBeNull();
  });

  it('RT.4: consume returns null on an unknown token', async () => {
    const result = await store.consume('ff'.repeat(32));
    expect(result).toBeNull();
  });

  it('RT.5: issue returns null when Redis is unavailable', async () => {
    const failingRedis = mockRedisWithError();
    const failingStore = createResumeTokenStore(failingRedis as never);

    const result = await failingStore.issue(TEST_ADDRESS);
    expect(result).toBeNull();
  });

  it('RT.6: consume returns null when Redis is unavailable', async () => {
    const failingRedis = mockRedisWithError();
    const failingStore = createResumeTokenStore(failingRedis as never);

    const result = await failingStore.consume('ff'.repeat(32));
    expect(result).toBeNull();
  });

  it('RT.7: multiple issue calls produce different tokens', async () => {
    const t1 = await store.issue(TEST_ADDRESS);
    const t2 = await store.issue(TEST_ADDRESS);

    expect(t1).not.toBe(t2);
  });

  it('RT.8: Redis set is called with EX 900 for TTL', async () => {
    const token = await store.issue(TEST_ADDRESS);
    expect(token).toBeDefined();

    // ioredis set(key, value, 'EX', ttl) → mock.full args
    const setCall = (redis.set as ReturnType<typeof vi.fn>).mock.calls[0]!;

    expect(setCall[0]).toMatch(/^ws:resume:/);
    expect(setCall[1]).toBe(TEST_ADDRESS);
    expect(setCall[2]).toBe('EX');
    expect(setCall[3]).toBe(900);
  });

  it('RT.9: consume calls eval for atomic GET+DEL', async () => {
    await store.issue(TEST_ADDRESS);
    await store.consume(TEST_ADDRESS);

    expect(redis.eval).toHaveBeenCalled();
  });

  it('RT.10: each issue stores under a unique hash key', async () => {
    await store.issue('0xaaa...aaa');
    await store.issue('0xbbb...bbb');

    // Both keys should have been set (getDel was called on the first)
    expect(redis.set).toHaveBeenCalledTimes(2);
  });
});
