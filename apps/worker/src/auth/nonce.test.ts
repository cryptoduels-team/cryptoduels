/**
 * Redis-backed NonceManager tests — generation, consumption, expiry.
 *
 * Uses ioredis-mock to test Redis semantics: TTL, GETDEL atomicity, EXISTS.
 * No lifecycle methods — Redis manages memory via TTL.
 */

import Redis from 'ioredis-mock';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NonceManager } from './nonce.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

describe('NonceManager (Redis)', () => {
  let redis: InstanceType<typeof Redis>;
  let manager: NonceManager;

  beforeEach(() => {
    redis = new Redis();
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
