/**
 * Mutation hardening tests for volume-cap.ts.
 *
 * Targets survived mutants from Stryker run (F3):
 * - Custom config propagation (maxPerHour, warningPct)
 * - Warning threshold boundary with custom config
 * - Cap boundary with custom config
 * - getCount/getRemaining with custom config
 */

import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockRedis } from '../testing/mock-redis-store.js';
import { VolumeCap } from './volume-cap.js';

const COUNTER_KEY = 'cryptoduels:operator:createDuel:count';

describe('Mutation hardening: volume-cap', () => {
  let redis: Redis;

  beforeEach(async () => {
    redis = createMockRedis() as unknown as Redis;
    await redis.flushall();
  });

  afterEach(() => {
    redis.quit();
  });

  describe('custom config propagation', () => {
    it('custom maxPerHour overrides default', () => {
      const cap = new VolumeCap(redis, { maxPerHour: 50 });
      expect(cap.getConfig().maxPerHour).toBe(50);
    });

    it('custom warningPct overrides default', () => {
      const cap = new VolumeCap(redis, { warningPct: 90 });
      expect(cap.getConfig().warningPct).toBe(90);
    });
  });

  describe('warning threshold with custom config', () => {
    it('warning fires at custom threshold (50% of 20 = 10)', async () => {
      const cap = new VolumeCap(redis, { maxPerHour: 20, warningPct: 50 });

      // Simulate 9 prior transactions
      for (let i = 0; i < 9; i++) {
        await redis.incr(COUNTER_KEY);
      }

      // 10th = 50% threshold → WARNING
      const result = await cap.checkAndIncrement();
      expect(result.allowed).toBe(true);
      expect(result.count).toBe(10);
      expect(result).toHaveProperty('reason', 'WARNING');
    });

    it('no warning below custom threshold', async () => {
      const cap = new VolumeCap(redis, { maxPerHour: 20, warningPct: 50 });

      for (let i = 0; i < 8; i++) {
        await redis.incr(COUNTER_KEY);
      }

      const result = await cap.checkAndIncrement();
      expect(result.allowed).toBe(true);
      expect(result.count).toBe(9);
      expect(result).not.toHaveProperty('reason');
    });
  });

  describe('cap boundary with custom config', () => {
    it('custom maxPerHour: rejects at custom cap', async () => {
      const cap = new VolumeCap(redis, { maxPerHour: 5 });

      for (let i = 0; i < 5; i++) {
        await redis.incr(COUNTER_KEY);
      }

      const result = await cap.checkAndIncrement();
      expect(result.allowed).toBe(false);
      expect(result.count).toBe(6);
      expect(result).toHaveProperty('reason', 'CAP_EXCEEDED');
    });

    it('custom maxPerHour: allows at custom cap', async () => {
      const cap = new VolumeCap(redis, { maxPerHour: 5 });

      for (let i = 0; i < 4; i++) {
        await redis.incr(COUNTER_KEY);
      }

      // 5th tx: count=5 = cap → WARNING (80% of 5 = 4, so 5 >= 4)
      const result = await cap.checkAndIncrement();
      expect(result.allowed).toBe(true);
      expect(result.count).toBe(5);
      expect(result).toHaveProperty('reason', 'WARNING');
    });
  });

  describe('fail-closed on Redis failure', () => {
    it('Redis failure → reject with DEGRADED reason (no in-memory fallback)', async () => {
      const failingRedis = {
        eval: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
        get: vi.fn().mockResolvedValue(null),
      } as unknown as Redis;

      const cap = new VolumeCap(failingRedis);

      const r1 = await cap.checkAndIncrement();
      expect(r1).toHaveProperty('allowed', false);
      expect(r1).toHaveProperty('reason', 'DEGRADED');
      expect(r1.count).toBe(0);

      const r2 = await cap.checkAndIncrement();
      expect(r2).toHaveProperty('allowed', false);
      expect(r2).toHaveProperty('reason', 'DEGRADED');
    });
  });

  describe('getRemaining with custom config', () => {
    it('returns custom maxPerHour when no transactions', async () => {
      const cap = new VolumeCap(redis, { maxPerHour: 50 });
      expect(await cap.getRemaining()).toBe(50);
    });

    it('returns remaining capacity relative to custom max', async () => {
      const cap = new VolumeCap(redis, { maxPerHour: 20 });
      for (let i = 0; i < 10; i++) {
        await redis.incr(COUNTER_KEY);
      }
      expect(await cap.getRemaining()).toBe(10);
    });

    it('returns 0 when at custom cap', async () => {
      const cap = new VolumeCap(redis, { maxPerHour: 5 });
      for (let i = 0; i < 5; i++) {
        await redis.incr(COUNTER_KEY);
      }
      expect(await cap.getRemaining()).toBe(0);
    });
  });
});
