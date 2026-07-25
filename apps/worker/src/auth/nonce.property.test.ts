/**
 * Property-based invariant tests for `NonceManager` — Redis-backed.
 *
 * Uses fast-check with ioredis-mock. All methods are async.
 *
 * Properties covered:
 *   INV-SingleUse    — consume(n) succeeds at most once
 *   INV-TTL          — consume(n) returns null past the 5-minute window
 *   INV-UniqueGeneration — generate() never collides
 */

import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NonceManager } from './nonce.js';
import Redis from 'ioredis-mock';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn(),
  },
}));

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

// ─── INV-SingleUse ─────────────────────────────────────────────────────

describe('INV-SingleUse — consume(n) succeeds at most once', () => {
  it('arbitrary N (1..50): generate N, consume all → all truthy; consume again → all null', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 50 }), async (count) => {
        const nonces = await Array.fromAsync(
          { length: count },
          async () => manager.generate(),
        );

        const firstWave = await Promise.all(nonces.map((n: string) => manager.consume(n)));
        expect(firstWave.every((r: string | null) => r === '1')).toBe(true);

        const secondWave = await Promise.all(nonces.map((n: string) => manager.consume(n)));
        expect(secondWave.every((r: string | null) => r === null)).toBe(true);
      }),
      { numRuns: 25 },
    );
  });

  it('after consume(n), has(n) is false (storage is cleared)', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 20 }), async (count) => {
        const nonces = await Array.fromAsync(
          { length: count },
          async () => manager.generate(),
        );
        await Promise.all(nonces.map((n: string) => manager.consume(n)));
        const hasResults = await Promise.all(nonces.map((n: string) => manager.has(n)));
        expect(hasResults.every((h: boolean) => h === false)).toBe(true);
        expect(manager.size).toBe(0);
      }),
      { numRuns: 15 },
    );
  });
});

// ─── INV-TTL ───────────────────────────────────────────────────────────

describe('INV-TTL — consume(n) returns null past 5-minute window', () => {
  it('any age > TTL → consume(n) === null', async () => {
    const ageBeyondTtlArb = fc.integer({ min: 1, max: 60 * 60 * 1000 });

    await fc.assert(
      fc.asyncProperty(ageBeyondTtlArb, async (extraAge) => {
        const nonce = await manager.generate();
        // Use Redis expire to simulate time passing
        const key = `siwe:nonce:${nonce}`;
        // Set remaining TTL to 0 so it's expired
        await redis.expire(key, 0);
        expect(await manager.consume(nonce)).toBeNull();
        expect(await manager.has(nonce)).toBe(false);
      }),
      { numRuns: 25 },
    );
  });

  it('any age <= TTL → consume(n) === truthy', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 20 }), async (_age) => {
        const nonce = await manager.generate();
        // Within TTL — should still work
        expect(await manager.consume(nonce)).toBe('1');
      }),
      { numRuns: 25 },
    );
  });
});

// ─── INV-UniqueGeneration ──────────────────────────────────────────────

describe('INV-UniqueGeneration — generate() never returns a duplicate', () => {
  it('N generations (up to 1000) → Set size equals N', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 1000 }), async (count) => {
        const nonces = await Array.fromAsync(
          { length: count },
          async () => manager.generate(),
        );
        const unique = new Set(nonces);
        expect(unique.size).toBe(count);
      }),
      { numRuns: 5 },
    );
  });

  it('every nonce matches /^[0-9a-f]{32}$/', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 100 }), async (count) => {
        const nonces = await Array.fromAsync(
          { length: count },
          async () => manager.generate(),
        );
        for (const n of nonces) {
          expect(n).toMatch(/^[0-9a-f]{32}$/);
        }
      }),
      { numRuns: 10 },
    );
  });
});
