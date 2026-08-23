/**
 * Redis-backed NonceManager tests — generation, consumption, expiry.
 *
 * Uses mock-redis-store to test Redis semantics: TTL, GETDEL atomicity, EXISTS.
 * No lifecycle methods — Redis manages memory via TTL.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockRedis } from '../testing/mock-redis-store.js';
import { NonceManager } from './nonce.js';

describe('NonceManager (Redis)', () => {
  let redis: import('ioredis').Redis;
  let manager: NonceManager;

  beforeEach(() => {
    redis = createMockRedis() as unknown as import('ioredis').Redis;
    manager = new NonceManager(redis);
  });

  afterEach(async () => {
    await redis.flushall();
    redis.disconnect();
  });

  describe('generate', () => {
    it('generates a 32-character hex nonce', async () => {
      const nonce = await manager.generate();
      expect(nonce).toMatch(/^[0-9a-f]{32}$/);
    });

    it('generates unique nonces', async () => {
      const nonces = new Set<string>();
      for (let i = 0; i < 100; i++) {
        nonces.add(await manager.generate());
      }
      expect(nonces.size).toBe(100);
    });

    it('stores nonce in Redis with TTL', async () => {
      const nonce = await manager.generate();
      const key = `siwe:nonce:${nonce}`;
      const val = await redis.get(key);
      expect(val).toBe('1');
      const ttl = await redis.ttl(key);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(300);
    });
  });

  describe('consume', () => {
    it('returns the stored value and deletes a valid nonce', async () => {
      const nonce = await manager.generate();
      const result = await manager.consume(nonce);
      expect(result).toBe('1');
      expect(await redis.get(`siwe:nonce:${nonce}`)).toBeNull();
    });

    it('returns null for unknown nonce', async () => {
      expect(await manager.consume('nonexistent')).toBeNull();
    });

    it('returns null for already-consumed nonce (single-use)', async () => {
      const nonce = await manager.generate();
      await manager.consume(nonce);
      expect(await manager.consume(nonce)).toBeNull();
    });

    it('returns null for expired nonce', async () => {
      const nonce = await manager.generate();
      const key = `siwe:nonce:${nonce}`;
      // Set TTL to 0 seconds so it expires immediately
      await redis.expire(key, 0);
      expect(await manager.consume(nonce)).toBeNull();
    });
  });

  describe('has', () => {
    it('returns true for valid nonce', async () => {
      const nonce = await manager.generate();
      expect(await manager.has(nonce)).toBe(true);
    });

    it('returns false for unknown nonce', async () => {
      expect(await manager.has('nonexistent')).toBe(false);
    });

    it('returns false after consumption', async () => {
      const nonce = await manager.generate();
      await manager.consume(nonce);
      expect(await manager.has(nonce)).toBe(false);
    });
  });

  describe('size', () => {
    it('always returns 0 — Redis manages memory', () => {
      expect(manager.size).toBe(0);
    });
  });
});

/**
 * NonceManager fallback — in-memory store when Redis is null.
 *
 * When the worker starts without REDIS_URL (Railway production today),
 * NonceManager must fall back to an in-memory Map so SIWE auth doesn't crash.
 */
describe('NonceManager (fallback in-memory)', () => {
  let manager: NonceManager;

  beforeEach(() => {
    // Redis is optional — null selects the in-memory fallback path.
    manager = new NonceManager(null);
  });

  describe('generate', () => {
    it('returns a 32-char lowercase hex string without throwing', async () => {
      const nonce = await manager.generate();
      expect(nonce).toMatch(/^[0-9a-f]{32}$/);
    });

    it('generates distinct nonces on successive calls', async () => {
      const nonceA = await manager.generate();
      const nonceB = await manager.generate();
      expect(nonceA).not.toBe(nonceB);
    });
  });

  describe('consume', () => {
    it('returns "1" and marks nonce as single-use', async () => {
      const nonce = await manager.generate();
      expect(await manager.consume(nonce)).toBe('1');
    });

    it('returns null on second consume (already used)', async () => {
      const nonce = await manager.generate();
      await manager.consume(nonce);
      expect(await manager.consume(nonce)).toBeNull();
    });

    it('returns null for an unknown nonce', async () => {
      expect(await manager.consume('desconocido')).toBeNull();
    });
  });

  describe('has', () => {
    it('returns true for a freshly generated nonce', async () => {
      const nonce = await manager.generate();
      expect(await manager.has(nonce)).toBe(true);
    });

    it('returns false after the nonce is consumed', async () => {
      const nonce = await manager.generate();
      await manager.consume(nonce);
      expect(await manager.has(nonce)).toBe(false);
    });

    it('returns false for an unknown nonce', async () => {
      expect(await manager.has('desconocido')).toBe(false);
    });
  });

  describe('size', () => {
    it('reflects the number of live nonces', async () => {
      expect(manager.size).toBe(0);
      const n1 = await manager.generate();
      const n2 = await manager.generate();
      expect(manager.size).toBe(2);
      await manager.consume(n1);
      expect(manager.size).toBe(1);
      await manager.consume(n2);
      expect(manager.size).toBe(0);
    });
  });

  describe('expiry pruning (memory leak guard)', () => {
    it('drops an expired nonce on the next generate so the Map stays bounded', async () => {
      const NONCE_TTL_MS = 300_000;
      vi.useFakeTimers();
      try {
        // Simulate a nonce that was never consumed (e.g. connection dropped).
        const orphan = await manager.generate();
        expect(manager.size).toBe(1);

        // Advance past the 5-minute TTL, then generate: prune should drop it.
        vi.setSystemTime(Date.now() + NONCE_TTL_MS + 1);
        const next = await manager.generate();
        expect(next).not.toBe(orphan);
        expect(manager.size).toBe(1); // orphan pruned, only `next` remains
        expect(await manager.consume(orphan)).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
