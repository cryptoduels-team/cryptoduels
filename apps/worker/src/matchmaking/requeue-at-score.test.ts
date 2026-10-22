import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import { requeueAtScore } from './requeue-at-score.js';

const A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as const;

function createRedis(inDuel = false) {
  const zsets = new Map<string, Map<string, number>>();
  const hashes = new Map<string, Record<string, string>>();
  const deleted: string[] = [];

  const redis = {
    async sismember() {
      return inDuel ? 1 : 0;
    },
    pipeline() {
      const ops: Array<() => void> = [];
      const api = {
        zadd(key: string, score: number, member: string) {
          ops.push(() => {
            const set = zsets.get(key) ?? new Map<string, number>();
            set.set(member, score);
            zsets.set(key, set);
          });
          return api;
        },
        hset(key: string, values: Record<string, string>) {
          ops.push(() => hashes.set(key, { ...values }));
          return api;
        },
        expire() {
          return api;
        },
        del(key: string) {
          ops.push(() => {
            deleted.push(key);
            hashes.delete(key);
          });
          return api;
        },
        async exec() {
          for (const op of ops) op();
          return [];
        },
      };
      return api;
    },
  };

  return { redis: redis as unknown as Redis, zsets, hashes, deleted };
}

const args = {
  address: A,
  tierId: 1,
  gameType: 3 as const,
  score: 1_700_000_000_000,
  playerKeyTtlSeconds: 600,
};

describe('requeueAtScore — the position a player already had', () => {
  it('writes the original score, not the current time', async () => {
    const { redis, zsets } = createRedis();

    await requeueAtScore(redis, args);

    expect(zsets.get('cryptoduels:mm:queue:1:3')?.get(A)).toBe(1_700_000_000_000);
  });

  it('restores the player metadata with joinedAt equal to the original score', async () => {
    const { redis, hashes } = createRedis();

    await requeueAtScore(redis, args);

    const key = `cryptoduels:mm:player:${A.toLowerCase()}`;
    const stored = hashes.get(key) ?? hashes.get(`cryptoduels:mm:player:${A}`);
    expect(stored?.joinedAt).toBe('1700000000000');
  });

  it('clears the duel hash so the player is not left pointing at a partner that is gone', async () => {
    const { redis, deleted } = createRedis();

    await requeueAtScore(redis, args);

    expect(deleted.some((k) => k.includes(':duel:'))).toBe(true);
  });

  it('refuses to pull back a player who is genuinely in another duel', async () => {
    const { redis, zsets } = createRedis(true);

    const result = await requeueAtScore(redis, args);

    expect(result.requeued).toBe(false);
    expect(result.reason).toBe('ALREADY_IN_DUEL_ELSEWHERE');
    expect(zsets.size).toBe(0);
  });
});
