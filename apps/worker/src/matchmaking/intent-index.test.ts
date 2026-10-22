import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import {
  findOpenIntents,
  indexIntent,
  intentDetailKey,
  intentIndexKeys,
  pruneExpiredIntents,
  removeIntent,
  removeIntentById,
} from './intent-index.js';

/**
 * The module talks to Redis through two shapes only: queued writes via
 * `pipeline()` and two reads (`zrange`, `hgetall`). This double implements
 * exactly those, so a change that starts using a third command fails loudly
 * instead of silently passing.
 */
function createRedis() {
  const zsets = new Map<string, Map<string, number>>();
  const hashes = new Map<string, Record<string, string>>();
  const expiries = new Map<string, number>();

  const zset = (key: string): Map<string, number> => {
    const existing = zsets.get(key);
    if (existing !== undefined) return existing;
    const created = new Map<string, number>();
    zsets.set(key, created);
    return created;
  };

  const redis = {
    pipeline() {
      const ops: Array<() => unknown> = [];
      const api = {
        zadd(key: string, score: number, member: string) {
          ops.push(() => {
            zset(key).set(member, score);
            return 1;
          });
          return api;
        },
        zrem(key: string, member: string) {
          ops.push(() => {
            zset(key).delete(member);
            return 1;
          });
          return api;
        },
        hset(key: string, values: Record<string, string>) {
          ops.push(() => {
            hashes.set(key, { ...values });
            return 1;
          });
          return api;
        },
        hgetall(key: string) {
          ops.push(() => hashes.get(key) ?? {});
          return api;
        },
        del(key: string) {
          ops.push(() => {
            hashes.delete(key);
            return 1;
          });
          return api;
        },
        expire(key: string, ttl: number) {
          ops.push(() => {
            expiries.set(key, ttl);
            return 1;
          });
          return api;
        },
        async exec() {
          return ops.map((op) => [null, op()]);
        },
      };
      return api;
    },
    async del(key: string) {
      hashes.delete(key);
      return 1;
    },
    async zrange(
      key: string,
      min: number,
      _max: string,
      _by: string,
      _limit: string,
      _offset: number,
      count: number,
    ) {
      return [...zset(key).entries()]
        .filter(([, score]) => score >= min)
        .sort((a, b) => a[1] - b[1])
        .slice(0, count)
        .map(([member]) => member);
    },
    async hgetall(key: string) {
      return hashes.get(key) ?? {};
    },
    async zremrangebyscore(key: string, _min: string, max: number) {
      const set = zset(key);
      let removed = 0;
      for (const [member, score] of [...set.entries()]) {
        if (score <= max) {
          set.delete(member);
          removed += 1;
        }
      }
      return removed;
    },
  };

  return { redis: redis as unknown as Redis, zsets, hashes, expiries };
}

const NOW = 1_700_000_000n;
const clock = () => NOW;
const PLAYER_A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as const;
const PLAYER_B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' as const;

function intent(overrides: Partial<Parameters<typeof indexIntent>[1]> = {}) {
  return {
    intentId: 1n,
    player: PLAYER_A,
    amount: 1_000_000n,
    gameType: 0,
    tierId: 1,
    expiresAt: NOW + 60n,
    ...overrides,
  };
}

describe('intent index — indexing', () => {
  it('indexes an intent into its (gameType, tier) sorted set with the expiry as score', async () => {
    const { redis, zsets } = createRedis();
    await indexIntent(redis, intent(), clock);

    const { sortedSet } = intentIndexKeys(0, 1);
    expect(zsets.get(sortedSet)?.get('1')).toBe(Number(NOW + 60n));
  });

  it('stores the detail hash with the lowercased player and stringified amounts', async () => {
    const { redis, hashes } = createRedis();
    await indexIntent(redis, intent(), clock);

    const detail = hashes.get(intentDetailKey(1n));
    expect(detail?.player).toBe(PLAYER_A.toLowerCase());
    expect(detail?.amount).toBe('1000000');
    expect(detail?.expiresAt).toBe((NOW + 60n).toString());
  });

  it('sets a TTL one minute past the expiry on both keys, so a dead worker leaves no orphan', async () => {
    const { redis, expiries } = createRedis();
    await indexIntent(redis, intent(), clock);

    expect(expiries.get(intentIndexKeys(0, 1).sortedSet)).toBe(120);
    expect(expiries.get(intentDetailKey(1n))).toBe(120);
  });

  it('is idempotent: indexing the same intent twice keeps one entry', async () => {
    const { redis, zsets } = createRedis();
    await indexIntent(redis, intent(), clock);
    await indexIntent(redis, intent(), clock);

    expect(zsets.get(intentIndexKeys(0, 1).sortedSet)?.size).toBe(1);
  });

  it('does not index an intent that is already past its expiry', async () => {
    const { redis, zsets, expiries } = createRedis();
    await indexIntent(redis, intent({ expiresAt: NOW - 10n }), clock);

    expect(zsets.get(intentIndexKeys(0, 1).sortedSet)?.size ?? 0).toBe(0);
    expect(expiries.size).toBe(0);
  });
});

describe('intent index — lookup', () => {
  it('returns open intents ordered by expiry, oldest first', async () => {
    const { redis } = createRedis();
    await indexIntent(redis, intent({ intentId: 2n, expiresAt: NOW + 50n }), clock);
    await indexIntent(redis, intent({ intentId: 1n, expiresAt: NOW + 40n }), clock);

    const found = await findOpenIntents(redis, { gameType: 0, tierId: 1, clock });

    expect(found.map((i) => i.intentId)).toEqual([1n, 2n]);
  });

  it('never returns an already expired intent, even if the pruner has not run', async () => {
    const { redis } = createRedis();
    await indexIntent(redis, intent({ intentId: 1n, expiresAt: NOW - 1n }), clock);

    expect(await findOpenIntents(redis, { gameType: 0, tierId: 1, clock })).toEqual([]);
  });

  it("excludes the caller's own intent, because the contract rejects a self-join", async () => {
    const { redis } = createRedis();
    await indexIntent(redis, intent({ intentId: 1n, player: PLAYER_A }), clock);
    await indexIntent(redis, intent({ intentId: 2n, player: PLAYER_B }), clock);

    const found = await findOpenIntents(redis, {
      gameType: 0,
      tierId: 1,
      excludePlayer: PLAYER_A,
      clock,
    });

    expect(found.map((i) => i.intentId)).toEqual([2n]);
  });

  it('is scoped to one (gameType, tier): another queue never leaks in', async () => {
    const { redis } = createRedis();
    await indexIntent(redis, intent({ intentId: 1n, gameType: 0, tierId: 1 }), clock);
    await indexIntent(redis, intent({ intentId: 2n, gameType: 0, tierId: 2 }), clock);
    await indexIntent(redis, intent({ intentId: 3n, gameType: 5, tierId: 1 }), clock);

    const found = await findOpenIntents(redis, { gameType: 0, tierId: 1, clock });

    expect(found.map((i) => i.intentId)).toEqual([1n]);
  });

  it('returns an empty list when a detail hash disappeared under a live member', async () => {
    const { redis, hashes } = createRedis();
    await indexIntent(redis, intent({ intentId: 1n }), clock);
    hashes.delete(intentDetailKey(1n));

    expect(await findOpenIntents(redis, { gameType: 0, tierId: 1, clock })).toEqual([]);
  });
});

describe('intent index — removal', () => {
  it('removes the member and the detail together', async () => {
    const { redis, zsets, hashes } = createRedis();
    await indexIntent(redis, intent({ intentId: 1n }), clock);
    await removeIntent(redis, { intentId: 1n, gameType: 0, tierId: 1 });

    expect(zsets.get(intentIndexKeys(0, 1).sortedSet)?.size).toBe(0);
    expect(hashes.get(intentDetailKey(1n))).toBeUndefined();
  });

  it('removes by id alone, resolving game and tier from the detail hash', async () => {
    const { redis, zsets } = createRedis();
    await indexIntent(redis, intent({ intentId: 7n, gameType: 2, tierId: 3 }), clock);
    await removeIntentById(redis, 7n);

    expect(zsets.get(intentIndexKeys(2, 3).sortedSet)?.size).toBe(0);
  });

  it('tolerates an unknown id: a create that predates the index must not throw', async () => {
    const { redis } = createRedis();
    await expect(removeIntentById(redis, 999n)).resolves.toBeUndefined();
  });
});

describe('intent index — pruning', () => {
  it('drops only the intents whose expiry has passed', async () => {
    const { redis, zsets } = createRedis();
    await indexIntent(redis, intent({ intentId: 1n, expiresAt: NOW + 5n }), clock);
    await indexIntent(redis, intent({ intentId: 2n, expiresAt: NOW + 9n }), clock);

    // Advance the clock past the first expiry only.
    const parseAfter = () => NOW + 7n;
    const pruned = await pruneExpiredIntents(
      redis,
      [
        { gameType: 0, tierId: 1 },
        { gameType: 0, tierId: 2 },
      ],
      parseAfter,
    );

    expect(pruned).toBe(1);
    expect([...(zsets.get(intentIndexKeys(0, 1).sortedSet)?.keys() ?? [])]).toEqual(['2']);
  });

  it('returns 0 on an empty index instead of failing', async () => {
    const { redis } = createRedis();
    expect(await pruneExpiredIntents(redis, [{ gameType: 0, tierId: 1 }], clock)).toBe(0);
  });
});
