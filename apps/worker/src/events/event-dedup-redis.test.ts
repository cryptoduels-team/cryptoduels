import type { Redis } from 'ioredis';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RedisEventDedup } from './event-dedup-redis.js';

function createMockRedis(): Redis {
  const store = new Map<string, string>();
  const sets = new Map<string, Set<string>>();

  const mock = {
    sismember: vi.fn(async (key: string, member: string) => {
      return sets.get(key)?.has(member) ? 1 : 0;
    }),
    sadd: vi.fn(async (key: string, ...members: string[]) => {
      if (!sets.has(key)) sets.set(key, new Set());
      const s = sets.get(key)!;
      let added = 0;
      for (const m of members) {
        if (!s.has(m)) {
          s.add(m);
          added++;
        }
      }
      return added;
    }),
    expire: vi.fn(async () => 1),
    del: vi.fn(async () => 1),
    // Expose internals for assertions
    _sets: sets,
    _store: store,
  } as unknown as Redis;

  return mock;
}

describe('RedisEventDedup', () => {
  let redis: Redis;
  let dedup: RedisEventDedup;

  beforeEach(() => {
    redis = createMockRedis();
    dedup = new RedisEventDedup(redis);
  });

  it('marks new events as processed', async () => {
    const result = await dedup.isProcessed('0xabc', 0);
    expect(result).toBe(false); // not yet processed
  });

  it('detects duplicates via SISMEMBER', async () => {
    await dedup.markProcessed('0xabc', 0);
    const result = await dedup.isProcessed('0xabc', 0);
    expect(result).toBe(true); // duplicate detected
  });

  it('uses txHash:logIndex as eventKey', async () => {
    await dedup.markProcessed('0xdef', 42);
    const mock = redis as unknown as { _sets: Map<string, Set<string>> };
    const events = mock._sets.get('events:processed');
    expect(events?.has('0xdef:42')).toBe(true);
  });

  it('sets 7-day TTL on SADD', async () => {
    await dedup.markProcessed('0xabc', 0);
    const mock = redis as unknown as { expire: ReturnType<typeof vi.fn> };
    // withJitter adds 0-3s to the base 7-day TTL (604800s)
    expect(mock.expire).toHaveBeenCalledWith('events:processed', expect.any(Number));
    const calledTtl = (mock.expire.mock.calls[0] as [string, number])[1];
    expect(calledTtl).toBeGreaterThanOrEqual(604800);
    expect(calledTtl).toBeLessThanOrEqual(604803);
  });

  it('different logIndex values are distinct events', async () => {
    await dedup.markProcessed('0xabc', 0);
    expect(await dedup.isProcessed('0xabc', 1)).toBe(false);
    expect(await dedup.isProcessed('0xabc', 0)).toBe(true);
  });
});
