/**
 * RedisRatingStore tests — the settle hook the duel resolution paths call.
 *
 * Contract (odd/tasks/elo-rating-engine.md boundary conditions):
 *  - the update is best-effort: a Redis failure NEVER throws out of
 *    `updateAfterSettle` (same contract as the queue's ratingSource hook);
 *  - the rating lives in its OWN durable hash (`cryptoduels:rating:{addr}`),
 *    never in `mm:player:{addr}`, which is ephemeral (600 s TTL, deleted on
 *    every match/queue exit);
 *  - a failing/corrupt READ logs a warn and falls back to 1500 for the read;
 *    the settle WRITE is then skipped so the fallback never becomes durable.
 */

import type { Redis } from 'ioredis';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type RatingSettleHook, RedisRatingStore, ratingKey } from './rating-engine.js';

function makeRedisStore(): {
  redis: Redis;
  hset: ReturnType<typeof vi.fn>;
  expire: ReturnType<typeof vi.fn>;
  pipeline: ReturnType<typeof vi.fn>;
} {
  const hset = vi.fn(async () => 1);
  const expire = vi.fn(async () => 1);
  const pipeline = vi.fn(() => ({
    hset,
    expire,
    exec: async () => [
      [null, 1],
      [null, 1],
    ],
  }));
  const redis = { hset, expire, pipeline } as unknown as Redis;
  return { redis, hset, expire, pipeline };
}

describe('RedisRatingStore', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('ratingSource adapter', () => {
    it('returns the stored integer rating for a known player', async () => {
      const { redis } = makeRedisStore();
      (redis as unknown as { hget: ReturnType<typeof vi.fn> }).hget = vi.fn(async () => '1723');
      const store = new RedisRatingStore(redis);

      await expect(
        store.ratingSource('0x00000000000000000000000000000000000000aa' as `0x${string}`),
      ).resolves.toBe(1723);
      expect((redis as unknown as { hget: ReturnType<typeof vi.fn> }).hget).toHaveBeenCalledWith(
        ratingKey('0x00000000000000000000000000000000000000aa'),
        'rating',
      );
    });

    it('returns undefined when the player has no rating (new player / missing key)', async () => {
      const { redis } = makeRedisStore();
      (redis as unknown as { hget: ReturnType<typeof vi.fn> }).hget = vi.fn(async () => null);
      const store = new RedisRatingStore(redis);

      await expect(
        store.ratingSource('0x00000000000000000000000000000000000000aa' as `0x${string}`),
      ).resolves.toBeUndefined();
    });

    it('a failing read returns undefined, never throws (join path must not block)', async () => {
      const { redis } = makeRedisStore();
      (redis as unknown as { hget: ReturnType<typeof vi.fn> }).hget = vi.fn(async () => {
        throw new Error('redis down');
      });
      const store = new RedisRatingStore(redis);

      await expect(
        store.ratingSource('0x00000000000000000000000000000000000000aa' as `0x${string}`),
      ).resolves.toBeUndefined();
    });

    it('rejects a corrupt stored value instead of poisoning the window', async () => {
      const { redis } = makeRedisStore();
      (redis as unknown as { hget: ReturnType<typeof vi.fn> }).hget = vi.fn(
        async () => 'not-a-number',
      );
      const store = new RedisRatingStore(redis);

      // The store treats a corrupt value as "no rating" — a Number() of
      // undefined would yield NaN, which the Lua parses as nil → 1500 anyway,
      // but returning undefined keeps the join honest.
      await expect(
        store.ratingSource('0x00000000000000000000000000000000000000aa' as `0x${string}`),
      ).resolves.toBeUndefined();
    });
  });

  describe('updateAfterSettle (the best-effort settle hook)', () => {
    it('win: updates both players from their stored (or default) ratings and persists', async () => {
      const { redis, hset } = makeRedisStore();
      (redis as unknown as { hget: ReturnType<typeof vi.fn> }).hget = vi.fn(async (key: string) =>
        key === ratingKey('0x00000000000000000000000000000000000000aa') ? '1500' : '1500',
      );
      const store = new RedisRatingStore(redis);

      await store.updateAfterSettle(
        '0x00000000000000000000000000000000000000aa',
        '0x00000000000000000000000000000000000000bb',
        '0x00000000000000000000000000000000000000aa',
      );

      expect(hset).toHaveBeenCalledWith(
        ratingKey('0x00000000000000000000000000000000000000aa'),
        'rating',
        '1516',
      );
      expect(hset).toHaveBeenCalledWith(
        ratingKey('0x00000000000000000000000000000000000000bb'),
        'rating',
        '1484',
      );
    });

    it('new players: both start at 1500 (DEFAULT_RATING) before the update', async () => {
      const { redis, hset } = makeRedisStore();
      (redis as unknown as { hget: ReturnType<typeof vi.fn> }).hget = vi.fn(async () => null);
      const store = new RedisRatingStore(redis);

      await store.updateAfterSettle(
        '0x00000000000000000000000000000000000000cc',
        '0x00000000000000000000000000000000000000dd',
        '0x00000000000000000000000000000000000000cc',
      );

      // No stored rating → both read as 1500 → ±16.
      expect(hset).toHaveBeenCalledWith(
        ratingKey('0x00000000000000000000000000000000000000cc'),
        'rating',
        '1516',
      );
      expect(hset).toHaveBeenCalledWith(
        ratingKey('0x00000000000000000000000000000000000000dd'),
        'rating',
        '1484',
      );
    });

    it('unattributable winner (not either player) → no write, no throw', async () => {
      const { redis, hset } = makeRedisStore();
      const store = new RedisRatingStore(redis);

      await store.updateAfterSettle(
        '0x00000000000000000000000000000000000000aa',
        '0x00000000000000000000000000000000000000bb',
        '0x0000000000000000000000000000000000000000', // reconcile's zero-address placeholder
      );

      expect(hset).not.toHaveBeenCalled();
    });

    it('best-effort: a failing write NEVER throws out of the hook (settlement must not fail)', async () => {
      const { redis } = makeRedisStore();
      (redis as unknown as { hget: ReturnType<typeof vi.fn> }).hget = vi.fn(async () => '1500');
      const store = new RedisRatingStore(redis);

      // Force the pipeline to fail.
      redis.pipeline = (() => ({
        hset: async () => 1,
        expire: async () => 1,
        exec: async () => {
          throw new Error('redis down');
        },
      })) as never;

      await expect(
        store.updateAfterSettle(
          '0x00000000000000000000000000000000000000aa',
          '0x00000000000000000000000000000000000000bb',
          '0x00000000000000000000000000000000000000aa',
        ),
      ).resolves.toBeUndefined();
    });

    it('best-effort: a failed read SKIPS the write — the fallback never baselines durable history', async () => {
      const { redis, hset } = makeRedisStore();
      (redis as unknown as { hget: ReturnType<typeof vi.fn> }).hget = vi.fn(async (key: string) => {
        if (key === ratingKey('0x00000000000000000000000000000000000000aa'))
          throw new Error('redis down');
        return '1500';
      });
      const store = new RedisRatingStore(redis);

      // Settles fine (never throws) but writes NOTHING: A's true rating is
      // unknown, so writing 1516 would permanently overwrite it on recovery.
      await expect(
        store.updateAfterSettle(
          '0x00000000000000000000000000000000000000aa',
          '0x00000000000000000000000000000000000000bb',
          '0x00000000000000000000000000000000000000aa',
        ),
      ).resolves.toBeUndefined();
      expect(hset).not.toHaveBeenCalled();
    });

    it('a corrupt stored value also skips the write (unknown true rating)', async () => {
      const { redis, hset } = makeRedisStore();
      (redis as unknown as { hget: ReturnType<typeof vi.fn> }).hget = vi.fn(async (key: string) =>
        key === ratingKey('0x00000000000000000000000000000000000000aa') ? 'garbage' : '1500',
      );
      const store = new RedisRatingStore(redis);

      await store.updateAfterSettle(
        '0x00000000000000000000000000000000000000aa',
        '0x00000000000000000000000000000000000000bb',
        '0x00000000000000000000000000000000000000aa',
      );
      expect(hset).not.toHaveBeenCalled();
    });

    it('a missing key is a fresh new player: the write proceeds (nothing to destroy)', async () => {
      const { redis, hset } = makeRedisStore();
      (redis as unknown as { hget: ReturnType<typeof vi.fn> }).hget = vi.fn(async () => null);
      const store = new RedisRatingStore(redis);

      await store.updateAfterSettle(
        '0x00000000000000000000000000000000000000aa',
        '0x00000000000000000000000000000000000000bb',
        '0x00000000000000000000000000000000000000aa',
      );
      expect(hset).toHaveBeenCalledTimes(2); // 1516 / 1484 from the 1500 baseline
    });

    it('a partial pipeline failure logs rating:partial_update instead of a false success', async () => {
      const { redis, hset } = makeRedisStore();
      const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      // Prime the hget mocks so the read path sees fresh ratings.
      (redis as unknown as { hget: unknown }).hget = vi.fn(async () => '1500');
      // exec() resolves with per-command [err, result] tuples — simulate the
      // second HSET failing while the first succeeds.
      (redis as unknown as { pipeline: unknown }).pipeline = vi.fn(() => ({
        hset: hset as unknown as (...args: unknown[]) => unknown,
        exec: async () => [
          [null, 1],
          [new Error('OOM'), null],
        ],
      }));
      const store = new RedisRatingStore(redis, log);

      await store.updateAfterSettle(
        '0x00000000000000000000000000000000000000aa',
        '0x00000000000000000000000000000000000000bb',
        '0x00000000000000000000000000000000000000aa',
      );
      // The guard's outcome: the partial-failure warn REPLACES the false
      // success — deleting the guard (or swapping its log level) fails here.
      expect(hset).toHaveBeenCalledTimes(2);
      const warnCodes = log.warn.mock.calls.map((c) => c[0]);
      expect(warnCodes).toContain('rating:partial_update');
      expect(log.info.mock.calls.map((c) => c[0])).not.toContain('rating:updated');
    });
  });

  describe('RatingSettleHook shape', () => {
    it('is exactly the (a, b, winner, opts?) => Promise<void> contract the handlers call', () => {
      const hook: RatingSettleHook = async () => undefined;
      const { redis } = makeRedisStore();
      const store = new RedisRatingStore(redis);
      // The store must be assignable to the hook type.
      const assignable: RatingSettleHook = store.updateAfterSettle.bind(store);
      expect(typeof hook).toBe('function');
      expect(typeof assignable).toBe('function');
    });
  });
});
