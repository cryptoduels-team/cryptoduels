import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import {
  clearProposalState,
  decodeProposalKey,
  encodeProposalKey,
  PENDING_SWEEP_KEY,
  sweepExpiredProposals,
} from './pending-sweep.js';

const A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as const;
const B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' as const;

function createRedis(entries: Array<{ member: string; score: number }> = []) {
  const zset = new Map(entries.map((e) => [e.member, e.score]));
  const hashes = new Map<string, Record<string, string>>();
  const sets = new Map<string, Set<string>>();
  const pipelineOps: Array<() => void> = [];

  const redis = {
    async zrange(key: string, min: string, max: string) {
      if (key !== PENDING_SWEEP_KEY) return [];
      const low = min === '-inf' ? Number.NEGATIVE_INFINITY : Number(min);
      const high = max === '+inf' ? Number.POSITIVE_INFINITY : Number(max);
      return [...zset.entries()]
        .filter(([, score]) => score >= low && score <= high)
        .sort((a, b) => a[1] - b[1])
        .map(([member]) => member);
    },
    async zrem(key: string, member: string) {
      if (key !== PENDING_SWEEP_KEY) return 0;
      return zset.delete(member) ? 1 : 0;
    },
    pipeline() {
      const api = {
        del(...keys: string[]) {
          pipelineOps.push(() => {
            for (const k of keys) hashes.delete(k);
          });
          return api;
        },
        srem(key: string, ...members: string[]) {
          pipelineOps.push(() => {
            const set = sets.get(key) ?? new Set<string>();
            for (const m of members) set.delete(m);
            sets.set(key, set);
          });
          return api;
        },
        async exec() {
          for (const op of pipelineOps) op();
          return [];
        },
      };
      return api;
    },
  };

  return { redis: redis as unknown as Redis, zset, hashes, sets };
}

function proposal(overrides: Partial<Parameters<typeof encodeProposalKey>[0]> = {}) {
  return {
    player1: A,
    player2: B,
    tierId: 1,
    gameType: 3,
    score1: 1_700_000_000_000,
    score2: 1_700_000_000_500,
    ...overrides,
  };
}

describe('pending sweep — the way back from a pairing nobody signed', () => {
  it('round-trips a proposal through the encoded member', () => {
    const encoded = encodeProposalKey(proposal());

    expect(decodeProposalKey(encoded)).toEqual(proposal());
  });

  it('rejects a member that is not two addresses and four numbers', () => {
    expect(decodeProposalKey('garbage')).toBeNull();
    expect(decodeProposalKey('0x1:0x2:1:3:4:5')).toBeNull();
  });

  it('undoes only the proposals whose deadline has passed', async () => {
    const expired = encodeProposalKey(proposal());
    const alive = encodeProposalKey(proposal({ player1: B, player2: A }));
    const { redis } = createRedis([
      { member: expired, score: 1_000 },
      { member: alive, score: 9_000 },
    ]);
    const requeued: string[] = [];

    const count = await sweepExpiredProposals({
      redis,
      now: () => 5_000,
      requeueAtOriginalPosition: async (p) => {
        requeued.push(p.player1);
      },
    });

    expect(count).toBe(1);
    expect(requeued).toEqual([A]);
  });

  it('restores each player to the score they had, not to the back of the queue', async () => {
    const member = encodeProposalKey(proposal());
    const { redis } = createRedis([{ member, score: 1_000 }]);
    const seen: Array<{ address: string; score: number }> = [];

    await sweepExpiredProposals({
      redis,
      now: () => 5_000,
      requeueAtOriginalPosition: async (p) => {
        seen.push({ address: p.player1, score: p.score1 });
        seen.push({ address: p.player2, score: p.score2 });
      },
    });

    expect(seen).toEqual([
      { address: A, score: 1_700_000_000_000 },
      { address: B, score: 1_700_000_000_500 },
    ]);
  });

  it('does not undo the same pairing twice when two sweeps race', async () => {
    const member = encodeProposalKey(proposal());
    const { redis } = createRedis([{ member, score: 1_000 }]);
    let calls = 0;
    const requeue = async () => {
      calls += 1;
    };

    const first = await sweepExpiredProposals({
      redis,
      now: () => 5_000,
      requeueAtOriginalPosition: requeue,
    });
    const second = await sweepExpiredProposals({
      redis,
      now: () => 5_000,
      requeueAtOriginalPosition: requeue,
    });

    expect(first).toBe(1);
    expect(second).toBe(0);
    expect(calls).toBe(1);
  });

  it('keeps sweeping the rest when one proposal fails, so one bad row cannot block the queue', async () => {
    const bad = encodeProposalKey(proposal());
    const good = encodeProposalKey(proposal({ player1: B, player2: A, score1: 1_700_000_000_001 }));
    const { redis } = createRedis([
      { member: bad, score: 1_000 },
      { member: good, score: 1_001 },
    ]);
    let attempted = 0;

    const count = await sweepExpiredProposals({
      redis,
      now: () => 5_000,
      requeueAtOriginalPosition: async (p) => {
        attempted += 1;
        if (p.player1 === A) throw new Error('queue unavailable');
      },
    });

    expect(attempted).toBe(2);
    expect(count).toBe(1);
  });

  it('clears the proposal and the in-duel marks, so the player is free to queue again', async () => {
    const { redis, hashes, sets } = createRedis();
    hashes.set(`cryptoduels:mm:pending:${A}`, { partner: B });
    hashes.set(`cryptoduels:mm:duel:${A}`, { partner: B });
    sets.set('cryptoduels:mm:induel', new Set([A, B]));

    await clearProposalState(redis, proposal());

    expect(hashes.size).toBe(0);
    expect([...(sets.get('cryptoduels:mm:induel') ?? [])]).toEqual([]);
  });
});
