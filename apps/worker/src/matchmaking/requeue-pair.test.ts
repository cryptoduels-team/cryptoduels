import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import { createPendingMatchSweeper } from './pending-sweeper.js';
import { REQUEUE_PAIR_LUA, requeuePair } from './requeue-pair.js';

const A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as const;
const B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' as const;

function createRedis(duelPartners: Record<string, string> = {}) {
  const zsets = new Map<string, Map<string, number>>();
  const hashes = new Map<string, Record<string, string>>();
  const sets = new Map<string, Set<string>>([
    ['cryptoduels:mm:induel', new Set(Object.keys(duelPartners))],
  ]);
  const deleted: string[] = [];
  let evalCalls = 0;
  for (const [addr, partner] of Object.entries(duelPartners)) {
    hashes.set(`cryptoduels:mm:duel:${addr}`, { partner });
  }

  const redis = {
    async eval(_lua: string, _numKeys: number, ...args: string[]) {
      evalCalls += 1;
      const [induelKey, q1, _p1h, q2, _p2h, d1, d2, pend1, pend2, a1, s1, a2, s2] =
        args as string[];
      const inDuel = sets.get(induelKey as string) ?? new Set<string>();
      const duelPartners: Record<string, string> = {};
      for (const [k, v] of hashes) {
        const p = v.partner;
        if (p !== undefined) duelPartners[k.replace('cryptoduels:mm:duel:', '')] = p;
      }
      let n = 0;
      for (const [addr, score, queueKey, duelKey, pendingKey, other] of [
        [a1, s1, q1, d1, pend1, a2],
        [a2, s2, q2, d2, pend2, a1],
      ] as const) {
        const currentPartner = duelPartners[addr as string];
        if (currentPartner !== undefined && currentPartner !== other) continue;
        const set = zsets.get(queueKey as string) ?? new Map<string, number>();
        set.set(addr as string, Number(score));
        zsets.set(queueKey as string, set);
        deleted.push(duelKey as string, pendingKey as string);
        hashes.delete(duelKey as string);
        hashes.delete(pendingKey as string);
        inDuel.delete(addr as string);
        n += 1;
      }
      return n;
    },
  };

  return { redis: redis as unknown as Redis, zsets, hashes, sets, deleted, calls: () => evalCalls };
}

describe('requeuePair — the pair comes back as a pair', () => {
  it('restores both players in a single Redis call, so a crash cannot split them', async () => {
    const { redis, zsets, calls } = createRedis();

    const restored = await requeuePair(redis, {
      player1: A,
      score1: 1_700_000_000_000,
      player2: B,
      score2: 1_700_000_000_500,
      tierId: 1,
      gameType: 3 as never,
      playerKeyTtlSeconds: 600,
    });

    expect(restored).toBe(2);
    expect(calls()).toBe(1);
    expect(zsets.get('cryptoduels:mm:queue:1:3')?.size).toBe(2);
  });

  it('sends nine keys and seven arguments, matching the script header', async () => {
    // A mismatch here is the exact failure that shipped once: the script read an
    // argument nobody passed and aborted mid-way.
    expect(REQUEUE_PAIR_LUA).toContain('KEYS[9]');
    expect(REQUEUE_PAIR_LUA).toContain('ARGV[7]');
    expect(REQUEUE_PAIR_LUA).not.toContain('ARGV[8]');
  });

  it('keeps both original scores, not the current time', async () => {
    const { redis, zsets } = createRedis();

    await requeuePair(redis, {
      player1: A,
      score1: 1_000,
      player2: B,
      score2: 2_000,
      tierId: 2,
      gameType: 3 as never,
      playerKeyTtlSeconds: 600,
    });

    const queue = zsets.get('cryptoduels:mm:queue:2:3');
    expect(queue?.get(A)).toBe(1_000);
    expect(queue?.get(B)).toBe(2_000);
  });

  it('skips a player whose duel partner is someone else, and still restores the other', async () => {
    const { redis, zsets } = createRedis({ [A]: '0xCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC' });

    const restored = await requeuePair(redis, {
      player1: A,
      score1: 1_000,
      player2: B,
      score2: 2_000,
      tierId: 1,
      gameType: 3 as never,
      playerKeyTtlSeconds: 600,
    });

    expect(restored).toBe(1);
    expect(zsets.get('cryptoduels:mm:queue:1:3')?.has(A)).toBe(false);
    expect(zsets.get('cryptoduels:mm:queue:1:3')?.has(B)).toBe(true);
  });

  it('clears the proposal hashes so nothing stale survives the sweep', async () => {
    const { redis, deleted } = createRedis();

    await requeuePair(redis, {
      player1: A,
      score1: 1_000,
      player2: B,
      score2: 2_000,
      tierId: 1,
      gameType: 3 as never,
      playerKeyTtlSeconds: 600,
    });

    expect(deleted.filter((k) => k.includes(':pending:'))).toHaveLength(2);
  });
});

describe('sweeper — one restore call per abandoned pair', () => {
  function proposalRedis(members: string[]) {
    const zset = new Map(members.map((m, i) => [m, 1_000 + i]));
    return {
      async zrange() {
        return [...zset.keys()];
      },
      async zrem(_k: string, m: string) {
        return zset.delete(m) ? 1 : 0;
      },
    } as unknown as Redis;
  }

  const member = [A, B, 1, 3, 1_000, 2_000].join(':');

  it('restores both players with a single atomic call', async () => {
    const calls: Array<{ player1: string; player2: string }> = [];
    const sweeper = createPendingMatchSweeper({
      redis: proposalRedis([member]),
      now: () => 9_999,
      requeuePair: async (args) => {
        calls.push({ player1: args.player1, player2: args.player2 });
        return 2;
      },
    });

    const undone = await sweeper();

    expect(undone).toBe(1);
    expect(calls).toEqual([{ player1: A, player2: B }]);
  });

  it('counts the pairing as undone even when both players were elsewhere', async () => {
    const sweeper = createPendingMatchSweeper({
      redis: proposalRedis([member]),
      now: () => 9_999,
      requeuePair: async () => 0,
    });

    await expect(sweeper()).resolves.toBe(1);
  });

  it('swallows a restore failure so one bad pair cannot stop the queue', async () => {
    const sweeper = createPendingMatchSweeper({
      redis: proposalRedis([member]),
      now: () => 9_999,
      requeuePair: async () => {
        throw new Error('redis down');
      },
    });

    await expect(sweeper()).resolves.toBe(0);
  });
});
