/**
 * Volume cap — real Redis semantics.
 *
 * The cap is a money control: it stops a bug from spending the operator wallet
 * in a loop. Two properties matter and only a real server can prove them:
 *
 *  1. the counter and its TTL are written atomically, so a crash can never
 *     leave a counter without expiry (a counter without TTL would stay at the
 *     cap forever and block every duel);
 *  2. when Redis is unreachable the control fails closed — the transaction is
 *     rejected, never allowed through an in-memory fallback.
 *
 * Run: pnpm wire:redis start && pnpm --filter worker test:integration
 */

import { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import { probeWireRedis, useWireRedis } from '../../test-support/redis-wire.js';
import { VolumeCap } from './volume-cap.js';

const COUNTER_KEY = 'cryptoduels:operator:createDuel:count';
const BASE_TTL_SECONDS = 3600;
const MAX_JITTER_SECONDS = 3;

const available = await probeWireRedis();

describe.skipIf(!available)('VolumeCap (wire)', () => {
  const redis = useWireRedis();

  it('counts up from zero and sets the TTL on the first increment', async () => {
    const cap = new VolumeCap(redis());

    expect(await cap.checkAndIncrement()).toEqual({ allowed: true, count: 1 });

    const ttl = await redis().ttl(COUNTER_KEY);
    expect(ttl).toBeGreaterThan(BASE_TTL_SECONDS - 10);
    expect(ttl).toBeLessThanOrEqual(BASE_TTL_SECONDS + MAX_JITTER_SECONDS);
  });

  it('does not extend the TTL on later increments (the hour window is fixed)', async () => {
    const cap = new VolumeCap(redis());

    await cap.checkAndIncrement();
    await redis().expire(COUNTER_KEY, 100); // simulate a window that is nearly over
    await cap.checkAndIncrement();

    expect(await cap.checkAndIncrement()).toEqual({ allowed: true, count: 3 });
    // Still close to 100s: the script only sets the expiry when count === 1.
    expect(await redis().ttl(COUNTER_KEY)).toBeLessThanOrEqual(100);
  });

  it('rejects the transaction past the cap and keeps counting', async () => {
    const cap = new VolumeCap(redis(), { maxPerHour: 3 });

    await cap.checkAndIncrement();
    await cap.checkAndIncrement();
    await cap.checkAndIncrement();

    expect(await cap.checkAndIncrement()).toEqual({
      allowed: false,
      count: 4,
      reason: 'CAP_EXCEEDED',
    });
    expect(await redis().get(COUNTER_KEY)).toBe('4');
  });

  it('reports the warning at the threshold, from the real counter', async () => {
    const cap = new VolumeCap(redis(), { maxPerHour: 5, warningPct: 80 });

    await cap.checkAndIncrement();
    await cap.checkAndIncrement();
    await cap.checkAndIncrement();
    await cap.checkAndIncrement();

    expect(await cap.checkAndIncrement()).toEqual({
      allowed: true,
      count: 5,
      reason: 'WARNING',
    });
  });

  it('getCount and getRemaining read the real counter', async () => {
    const cap = new VolumeCap(redis(), { maxPerHour: 10 });

    expect(await cap.getCount()).toBe(0);
    expect(await cap.getRemaining()).toBe(10);

    await cap.checkAndIncrement();
    await cap.checkAndIncrement();

    expect(await cap.getCount()).toBe(2);
    expect(await cap.getRemaining()).toBe(8);
  });

  it('fails closed when Redis is unreachable, and leaves no counter behind', async () => {
    // A client pointed at a closed port is the real failure this control faces
    // (Redis restart, network partition). The cap must reject, not allow.
    const unreachable = new Redis('redis://127.0.0.1:6390', {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
      connectTimeout: 300,
    });
    unreachable.on('error', () => {});

    try {
      const cap = new VolumeCap(unreachable);

      expect(await cap.checkAndIncrement()).toEqual({
        allowed: false,
        count: 0,
        reason: 'DEGRADED',
      });

      expect(await redis().exists(COUNTER_KEY)).toBe(0);
    } finally {
      unreachable.disconnect();
    }
  });
});
