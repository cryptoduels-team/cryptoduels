/**
 * In-flight operator nonce persistence — real Redis.
 *
 * When the operator submits a transaction it records the nonce, hash and fees
 * before waiting. If the worker dies, the replacement process must find that
 * record: a lost nonce means a second transaction on the same nonce (replaced or
 * dropped) and, at worst, a payment that silently never lands. So the guarantees
 * are TTL, SCAN discovery and DEL — Redis semantics, not logic to be faked.
 *
 * Run: pnpm wire:redis start && pnpm --filter worker test:integration
 */
import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import { probeWireRedis, useWireRedis } from '../testing/redis-wire.js';
import {
  clearInflight,
  type InflightEntry,
  persistInflight,
  recoverInflight,
} from './nonce-persist.js';

const TTL_SECONDS = 3_600;
const available = await probeWireRedis();

const makeEntry = (
  nonce: number,
  hash: `0x${string}` = '0xabc123' as `0x${string}`,
): InflightEntry => ({
  hash,
  to: '0xreceiver' as `0x${string}`,
  data: `0xdata${nonce}` as `0x${string}`,
  maxFeePerGas: 50_000_000_000n,
  maxPriorityFeePerGas: 20_000_000_000n,
  submittedAt: 1_700_000_000_000,
});

describe.skipIf(!available)('nonce persistence (wire)', () => {
  const wire = useWireRedis();

  it('stores the entry as JSON under operator:inflight:{nonce} with a 1h TTL', async () => {
    const redis = wire();

    await persistInflight(redis, 42, makeEntry(42));

    const raw = await redis.get('operator:inflight:42');
    expect(raw).not.toBeNull();

    const ttl = await redis.ttl('operator:inflight:42');
    expect(ttl).toBeGreaterThan(TTL_SECONDS - 60);
    expect(ttl).toBeLessThanOrEqual(TTL_SECONDS);
  });

  it('serializes BigInt fees as decimal strings', async () => {
    const redis = wire();

    await persistInflight(redis, 42, makeEntry(42));

    const parsed = JSON.parse((await redis.get('operator:inflight:42')) ?? '{}') as Record<
      string,
      unknown
    >;
    expect(parsed.maxFeePerGas).toBe('50000000000');
    expect(parsed.maxPriorityFeePerGas).toBe('20000000000');
  });

  it('recovers every in-flight entry the previous process left behind', async () => {
    const redis = wire();
    await persistInflight(redis, 42, makeEntry(42, '0xaaa' as `0x${string}`));
    await persistInflight(redis, 43, makeEntry(43, '0xbbb' as `0x${string}`));

    const recovered = await recoverInflight(redis);

    expect(recovered.size).toBe(2);
    expect(recovered.get(42)?.hash).toBe('0xaaa');
    expect(recovered.get(43)?.hash).toBe('0xbbb');
    expect(recovered.get(42)?.maxFeePerGas).toBe(50_000_000_000n);
  });

  it('recovers nothing when no entries exist', async () => {
    expect((await recoverInflight(wire())).size).toBe(0);
  });

  it('does not recover an entry whose TTL already expired', async () => {
    const redis = wire();
    await persistInflight(redis, 42, makeEntry(42));
    await redis.expire('operator:inflight:42', 0);

    expect((await recoverInflight(redis)).size).toBe(0);
  });

  it('clearInflight deletes only the given nonce', async () => {
    const redis = wire();
    await persistInflight(redis, 42, makeEntry(42));
    await persistInflight(redis, 43, makeEntry(43));

    await clearInflight(redis, 42);

    expect(await redis.exists('operator:inflight:42')).toBe(0);
    expect(await redis.exists('operator:inflight:43')).toBe(1);
  });
});
