import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Redis } from './with-idempotency.js';
import { withIdempotency } from './with-idempotency.js';

/** Minimal ioredis-compatible mock for the Redis interface used by withIdempotency. */
function createMockRedis(): { redis: Redis; store: Map<string, string>; setCalls: unknown[][] } {
  const store = new Map<string, string>();
  const setCalls: unknown[][] = [];
  const setSpy = vi.fn(async (key: string, value: string, ...args: unknown[]) => {
    setCalls.push([key, value, ...args]);
    const isNx = args.includes('NX');
    if (isNx && store.has(key)) return null;
    store.set(key, value);
    return 'OK';
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any — test mock
  const redis: Redis = {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any — test mock
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any — test mock
    set: setSpy as unknown as (
      key: string,
      value: string,
      ...args: unknown[]
    ) => Promise<string | null>,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any — test mock
    del: vi.fn(async (key: string) => {
      store.delete(key);
      return 1;
    }),
  };
  return { redis, store, setCalls };
}

describe('withIdempotency', () => {
  let redis: Redis;
  let setCalls: unknown[][];

  beforeEach(() => {
    const { redis: r, setCalls: c } = createMockRedis();
    redis = r;
    setCalls = c;
  });

  it('executes handler and returns result on first call', async () => {
    const handler = vi.fn().mockResolvedValue({ ok: true });

    const result = await withIdempotency(redis, 'key1', handler);

    expect(result.result).toEqual({ ok: true });
    expect(result.wasDuplicate).toBe(false);
    expect(handler).toHaveBeenCalledOnce();
  });

  it('returns cached result on duplicate key', async () => {
    const handler = vi.fn().mockResolvedValue({ ok: true });

    await withIdempotency(redis, 'key1', handler);
    const dup = await withIdempotency(redis, 'key1', handler);

    expect(dup.result).toEqual({ ok: true });
    expect(dup.wasDuplicate).toBe(true);
    expect(handler).toHaveBeenCalledOnce();
  });

  it('does not cache failed handler — allows retry', async () => {
    const handler = vi
      .fn()
      .mockRejectedValueOnce(new Error('transient'))
      .mockResolvedValueOnce({ ok: true });

    await expect(withIdempotency(redis, 'key1', handler)).rejects.toThrow('transient');

    const retry = await withIdempotency(redis, 'key1', handler);
    expect(retry.result).toEqual({ ok: true });
    expect(retry.wasDuplicate).toBe(false);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('deletes claim key on handler error', async () => {
    const handler = vi.fn().mockRejectedValue(new Error('fail'));

    await expect(withIdempotency(redis, 'key1', handler)).rejects.toThrow('fail');

    expect(redis.del).toHaveBeenCalledWith('idem:key1');
  });

  it('uses custom TTL for result storage', async () => {
    const handler = vi.fn().mockResolvedValue('done');

    await withIdempotency(redis, 'key1', handler, { ttlSeconds: 600 });

    // Second SET call stores the result with custom TTL (first SET is the claim)
    const resultCall = setCalls[1];
    expect(resultCall).toEqual(['idem:key1', '"done"', 'EX', 600]);
  });

  it('different keys execute independently', async () => {
    const handler = vi.fn().mockImplementation(async (k: string) => `result-${k}`);

    const r1 = await withIdempotency(redis, 'a', () => handler('a'));
    const r2 = await withIdempotency(redis, 'b', () => handler('b'));

    expect(r1.result).toBe('result-a');
    expect(r2.result).toBe('result-b');
    expect(handler).toHaveBeenCalledTimes(2);
  });
});
