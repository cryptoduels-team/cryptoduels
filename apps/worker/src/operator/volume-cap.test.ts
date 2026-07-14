/**
 * Volume Cap — tests for Redis counter with TTL operator tx/hour limit.
 */

import type { Redis } from 'ioredis';
import RedisMock from 'ioredis-mock';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VolumeCap } from './volume-cap.js';

vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const COUNTER_KEY = 'cryptoduels:operator:createDuel:count';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('VolumeCap', () => {
  let redis: Redis;
  let cap: VolumeCap;

  beforeEach(async () => {
    redis = new RedisMock() as unknown as Redis;
    await redis.flushall();
    cap = new VolumeCap(redis);
  });

  afterEach(() => {
    redis.disconnect();
  });

  describe('checkAndIncrement', () => {
    it('increments counter from 0 to 1 and sets TTL on first increment', async () => {
      const result = await cap.checkAndIncrement();
      expect(result).toEqual({ allowed: true, count: 1 });

      const ttl = await redis.ttl(COUNTER_KEY);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(3600);
    });

    it('allows transactions under the cap', async () => {
      // Simulate 50 prior transactions
      for (let i = 0; i < 50; i++) {
        await redis.incr(COUNTER_KEY);
      }

      const result = await cap.checkAndIncrement();
      expect(result.allowed).toBe(true);
      expect(result.count).toBe(51);
    });

    it('allows the cap-reached transaction (count hits max)', async () => {
      // Simulate 99 prior transactions
      for (let i = 0; i < 99; i++) {
        await redis.incr(COUNTER_KEY);
      }

      const result = await cap.checkAndIncrement();
      expect(result).toEqual({ allowed: true, count: 100, reason: 'WARNING' });
    });

    it('rejects transactions over the cap', async () => {
      // Simulate 100 prior transactions (at cap)
      for (let i = 0; i < 100; i++) {
        await redis.incr(COUNTER_KEY);
      }

      const result = await cap.checkAndIncrement();
      expect(result.allowed).toBe(false);
      expect(result.count).toBe(101);
      expect(result).toHaveProperty('reason', 'CAP_EXCEEDED');
    });

    it('emits WARNING when crossing the warning threshold', async () => {
      // Simulate 79 prior transactions
      for (let i = 0; i < 79; i++) {
        await redis.incr(COUNTER_KEY);
      }

      // 80th transaction hits warning threshold (80% of 100)
      const result = await cap.checkAndIncrement();
      expect(result.allowed).toBe(true);
      expect(result.count).toBe(80);
      expect(result).toHaveProperty('reason', 'WARNING');
    });

    it('does not emit WARNING below the threshold', async () => {
      // Simulate 60 prior transactions
      for (let i = 0; i < 60; i++) {
        await redis.incr(COUNTER_KEY);
      }

      const result = await cap.checkAndIncrement();
      expect(result.allowed).toBe(true);
      expect(result.count).toBe(61);
      expect(result).not.toHaveProperty('reason');
    });

    it('respects custom maxPerHour config', async () => {
      const customCap = new VolumeCap(redis, { maxPerHour: 10 });

      // Simulate 9 prior transactions
      for (let i = 0; i < 9; i++) {
        await redis.incr(COUNTER_KEY);
      }

      const result = await customCap.checkAndIncrement();
      expect(result).toEqual({ allowed: true, count: 10, reason: 'WARNING' });

      // 11th should be rejected
      const over = await customCap.checkAndIncrement();
      expect(over.allowed).toBe(false);
      expect(over).toHaveProperty('reason', 'CAP_EXCEEDED');
    });
  });

  describe('getCount', () => {
    it('returns 0 when no transactions exist', async () => {
      expect(await cap.getCount()).toBe(0);
    });

    it('returns current count', async () => {
      await redis.incr(COUNTER_KEY);
      await redis.incr(COUNTER_KEY);
      expect(await cap.getCount()).toBe(2);
    });
  });

  describe('getRemaining', () => {
    it('returns maxPerHour when no transactions exist', async () => {
      expect(await cap.getRemaining()).toBe(100);
    });

    it('returns remaining capacity', async () => {
      for (let i = 0; i < 30; i++) {
        await redis.incr(COUNTER_KEY);
      }
      expect(await cap.getRemaining()).toBe(70);
    });

    it('returns 0 when at or over cap', async () => {
      for (let i = 0; i < 100; i++) {
        await redis.incr(COUNTER_KEY);
      }
      expect(await cap.getRemaining()).toBe(0);
    });
  });

  describe('getConfig', () => {
    it('returns default config', () => {
      expect(cap.getConfig()).toEqual({
        maxPerHour: 100,
        warningPct: 80,
      });
    });

    it('returns custom config', () => {
      const custom = new VolumeCap(redis, { maxPerHour: 50, warningPct: 90 });
      expect(custom.getConfig()).toEqual({
        maxPerHour: 50,
        warningPct: 90,
      });
    });
  });
});
