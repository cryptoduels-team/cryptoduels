/**
 * NonceManager — real Redis semantics.
 *
 * A SIWE nonce is single-use: if a consumed nonce could be replayed, an
 * attacker replays a signed message and takes over a session. The guarantees
 * are all Redis-level (TTL window, atomic consume, absence after consume), so
 * they are proven against a real server rather than a fake that could drift.
 *
 * Run: pnpm wire:redis start && pnpm --filter worker test:integration
 */

import { describe, expect, it } from 'vitest';
import { probeWireRedis, useWireRedis } from '../../test-support/redis-wire.js';
import { NonceManager } from './nonce.js';

const NONCE_TTL_SECONDS = 300;
const available = await probeWireRedis();

describe.skipIf(!available)('NonceManager (wire)', () => {
  const redis = useWireRedis();
  const manager = () => new NonceManager(redis());

  describe('generate', () => {
    it('returns 32 hex characters and stores it with the 5-minute TTL', async () => {
      const nonceManager = manager();

      const nonce = await nonceManager.generate();

      expect(nonce).toMatch(/^[0-9a-f]{32}$/);
      expect(await redis().get(`siwe:nonce:${nonce}`)).toBe('1');
      const ttl = await redis().ttl(`siwe:nonce:${nonce}`);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(NONCE_TTL_SECONDS);
    });

    it('never repeats a nonce across 200 generations', async () => {
      const nonceManager = manager();

      const nonces = new Set<string>();
      for (let i = 0; i < 200; i++) nonces.add(await nonceManager.generate());

      expect(nonces.size).toBe(200);
    });
  });

  describe('consume', () => {
    it('returns the stored marker and deletes the key', async () => {
      const nonceManager = manager();
      const nonce = await nonceManager.generate();

      expect(await nonceManager.consume(nonce)).toBe('1');
      expect(await redis().get(`siwe:nonce:${nonce}`)).toBeNull();
    });

    it('is single-use: the second consume of the same nonce returns null', async () => {
      const nonceManager = manager();
      const nonce = await nonceManager.generate();

      await nonceManager.consume(nonce);

      expect(await nonceManager.consume(nonce)).toBeNull();
    });

    it('returns null for an unknown nonce', async () => {
      expect(await manager().consume('nonexistent')).toBeNull();
    });

    it('returns null once the key has expired', async () => {
      const nonceManager = manager();
      const nonce = await nonceManager.generate();

      await redis().expire(`siwe:nonce:${nonce}`, 0);

      expect(await nonceManager.consume(nonce)).toBeNull();
      expect(await redis().exists(`siwe:nonce:${nonce}`)).toBe(0);
    });

    it('consumes exactly one of two concurrent requests for the same nonce', async () => {
      const nonceManager = manager();
      const nonce = await nonceManager.generate();

      const results = await Promise.all([nonceManager.consume(nonce), nonceManager.consume(nonce)]);

      expect(results.filter((r) => r === '1')).toHaveLength(1);
      expect(results.filter((r) => r === null)).toHaveLength(1);
    });
  });

  describe('has', () => {
    it('reflects generation and consumption', async () => {
      const nonceManager = manager();
      const nonce = await nonceManager.generate();

      expect(await nonceManager.has(nonce)).toBe(true);

      await nonceManager.consume(nonce);

      expect(await nonceManager.has(nonce)).toBe(false);
    });

    it('is false for an unknown nonce', async () => {
      expect(await manager().has('nonexistent')).toBe(false);
    });
  });

  it('reports size 0: memory belongs to Redis, not to the manager', () => {
    expect(manager().size).toBe(0);
  });
});
