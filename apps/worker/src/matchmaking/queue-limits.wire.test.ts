/**
 * Queue limits — the timeout map and the stale-entry sweep, on a real Redis.
 *
 * Two things keep the queue honest under load: the per-tier timeout ladder
 * (cheap tiers rotate faster) and the sweep that removes entries whose owner
 * never came back. Both are state behaviour, so they run against the wire tier
 * instead of a fake that could drift from Redis' own semantics.
 *
 * Run: pnpm wire:redis start && pnpm --filter worker test:integration
 */

import { describe, expect, it } from 'vitest';
import { probeWireRedis, useWireRedis } from '../../test-support/redis-wire.js';
import { expireStaleQueueEntries, QUEUE_TIMEOUT_S } from './queue-timeout.js';
import { MAX_QUEUE_SIZE, RedisMatchmakingQueue } from './redis-queue.js';

const available = await probeWireRedis();

const makeAddr = (seed: string): `0x${string}` =>
  `0x${seed.padEnd(40, '0').slice(0, 40)}` as `0x${string}`;

describe('MAX_QUEUE_SIZE', () => {
  it('is a positive cap', () => {
    expect(typeof MAX_QUEUE_SIZE).toBe('number');
    expect(MAX_QUEUE_SIZE).toBeGreaterThan(0);
  });
});

describe('QUEUE_TIMEOUT_S — the ladder', () => {
  it.each([
    { tier: 1, seconds: 30 },
    { tier: 5, seconds: 45 },
    { tier: 10, seconds: 60 },
    { tier: 50, seconds: 120 },
    { tier: 100, seconds: 60 },
  ])('tier $tier waits $seconds seconds', ({ tier, seconds }) => {
    expect(QUEUE_TIMEOUT_S[tier]).toBe(seconds);
  });

  it('is monotonic for the tiers that carry more money', () => {
    expect(QUEUE_TIMEOUT_S[1]).toBeLessThan(QUEUE_TIMEOUT_S[5]);
    expect(QUEUE_TIMEOUT_S[5]).toBeLessThan(QUEUE_TIMEOUT_S[10]);
    expect(QUEUE_TIMEOUT_S[10]).toBeLessThan(QUEUE_TIMEOUT_S[50]);
  });
});

describe.skipIf(!available)('queue state (wire)', () => {
  const redis = useWireRedis();

  it('accepts a player while the queue is under the cap', async () => {
    const queue = new RedisMatchmakingQueue(redis());

    const result = await queue.addPlayer(makeAddr('aaa'), 1, 0);

    expect(result.success).toBe(true);
    expect(await queue.queueDepth(1, 0)).toBe(1);
  });

  it('sweeps an entry older than the tier timeout and keeps a fresh one', async () => {
    const now = Date.now();
    const stale = makeAddr('aaa');
    const fresh = makeAddr('bbb');

    await redis().zadd('cryptoduels:mm:queue:1:0', now - 45_000, stale);
    await redis().zadd('cryptoduels:mm:queue:1:0', now - 10_000, fresh);

    await expireStaleQueueEntries(redis(), 0, 1);

    const remaining = await redis().zrange('cryptoduels:mm:queue:1:0', '0', '-1');
    expect(remaining).toEqual([fresh]);
  });
});
