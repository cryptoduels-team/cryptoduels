/**
 * In-flight nonce persistence tests — Redis SET/SCAN/DEL with TTL.
 *
 * Mocks ioredis methods directly (no real Redis needed).
 * BigInt → string serialization verified (AGENTS.md rule).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearInflight,
  type InflightEntry,
  persistInflight,
  recoverInflight,
} from './nonce-persist.js';

function makeEntry(
  _nonce: number,
  hash: `0x${string}` = '0xabc123' as `0x${string}`,
): InflightEntry {
  return {
    hash,
    to: '0xreceiver' as `0x${string}`,
    data: '0x01' as `0x${string}`,
    maxFeePerGas: 50_000_000_000n,
    maxPriorityFeePerGas: 20_000_000_000n,
    submittedAt: 1_700_000_000,
  };
}

function createMockRedis() {
  const store = new Map<string, string>();

  return {
    set: vi.fn(async (key: string, value: string, ...args: unknown[]) => {
      store.set(key, value);
      // args[0] === 'EX' means TTL is set
      if (args[0] === 'EX') {
        store.set(`${key}__ttl`, String(args[1]));
      }
    }),
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    del: vi.fn(async (...keys: string[]) => {
      for (const key of keys) store.delete(key);
    }),
    scan: vi.fn(async (cursor: number, ...args: unknown[]) => {
      // ioredis SCAN signature: scan(cursor, MATCH, pattern, COUNT, n)
      // or: scan(cursor, callback)
      if (typeof args[0] === 'function') {
        // callback form — not used in our tests
        return [0, []] as [number, string[]];
      }
      // args array: ['MATCH', pattern, 'COUNT', n]
      const matchIdx = args.indexOf('MATCH');
      if (matchIdx === -1) return [0, [] as string[]];
      const pattern = args[matchIdx + 1] as string;
      if (cursor !== 0) return [0, [] as string[]];

      const keys = Array.from(store.keys())
        .filter((k) => !k.endsWith('__ttl'))
        .filter((k) => {
          if (!pattern.includes('*')) return k === pattern;
          const base = pattern.replace('*', '');
          return k.startsWith(base);
        });
      return [0, keys] as [number, string[]];
    }),
  } as unknown as import('ioredis').Redis;
}

describe('nonce-persist — persistInflight', () => {
  let redis: ReturnType<typeof createMockRedis>;

  beforeEach(() => {
    redis = createMockRedis();
  });

  it('NFP.1 — stores entry JSON under operator:inflight:{nonce}', async () => {
    const entry = makeEntry(42);
    await persistInflight(redis, 42, entry);

    expect(redis.set).toHaveBeenCalledWith('operator:inflight:42', expect.any(String), 'EX', 3_600);
  });

  it('NFP.2 — TTL is 3600s (1h)', async () => {
    const entry = makeEntry(42);
    await persistInflight(redis, 42, entry);

    // Check that SET was called with EX 3600
    const callArgs = (redis.set as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      string,
      ...unknown[],
    ];
    expect(callArgs[2]).toBe('EX');
    expect(callArgs[3]).toBe(3_600);
  });

  it('NFP.3 — BigInt fields serialized as strings', async () => {
    const entry = makeEntry(42);
    await persistInflight(redis, 42, entry);

    const jsonStr = (redis.set as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as string;
    const parsed = JSON.parse(jsonStr);

    // BigInt must be string, not number
    expect(typeof parsed.maxFeePerGas).toBe('string');
    expect(typeof parsed.maxPriorityFeePerGas).toBe('string');
    expect(parsed.maxFeePerGas).toBe('50000000000');
    expect(parsed.maxPriorityFeePerGas).toBe('20000000000');
  });
});

describe('nonce-persist — recoverInflight', () => {
  let redis: ReturnType<typeof createMockRedis>;

  beforeEach(() => {
    redis = createMockRedis();
  });

  it('NFP.4 — recovers entries from matching keys', async () => {
    // Pre-populate mock store
    const entry1 = makeEntry(42, '0xaaa' as `0x${string}`);
    const entry2 = makeEntry(43, '0xbbb' as `0x${string}`);

    redis.set(
      'operator:inflight:42',
      JSON.stringify({
        hash: entry1.hash,
        to: entry1.to,
        data: entry1.data,
        maxFeePerGas: entry1.maxFeePerGas.toString(),
        maxPriorityFeePerGas: entry1.maxPriorityFeePerGas.toString(),
        submittedAt: entry1.submittedAt,
      }),
      'EX',
      3_600,
    );

    redis.set(
      'operator:inflight:43',
      JSON.stringify({
        hash: entry2.hash,
        to: entry2.to,
        data: entry2.data,
        maxFeePerGas: entry2.maxFeePerGas.toString(),
        maxPriorityFeePerGas: entry2.maxPriorityFeePerGas.toString(),
        submittedAt: entry2.submittedAt,
      }),
      'EX',
      3_600,
    );

    const recovered = await recoverInflight(redis);

    expect(recovered.size).toBe(2);
    expect(recovered.get(42)?.hash).toBe('0xaaa');
    expect(recovered.get(43)?.hash).toBe('0xbbb');
    // BigInt deserialized back
    expect(recovered.get(42)?.maxFeePerGas).toBe(50_000_000_000n);
  });

  it('NFP.5 — returns empty map when no keys exist', async () => {
    const recovered = await recoverInflight(redis);
    expect(recovered.size).toBe(0);
  });
});

describe('nonce-persist — clearInflight', () => {
  let redis: ReturnType<typeof createMockRedis>;

  beforeEach(() => {
    redis = createMockRedis();
  });

  it('NFP.6 — deletes key for given nonce', async () => {
    await persistInflight(redis, 42, makeEntry(42));
    expect(redis.del).not.toHaveBeenCalled();

    await clearInflight(redis, 42);

    expect(redis.del).toHaveBeenCalledWith('operator:inflight:42');
  });
});
