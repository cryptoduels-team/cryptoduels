import type { ServerMessage } from '@cryptoduels/shared/types/message-server';
import type { Redis } from 'ioredis';
import type { Log } from 'viem';
import { describe, expect, it } from 'vitest';
import { handleIntentEvent } from './intent-tracking.js';

const CREATOR = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as const;
const JOINER = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' as const;

const log = { removed: false } as Log;

/**
 * A Redis double that answers the four key shapes this path touches: the
 * proposal lookup, the join-ready marker, and the index pipeline.
 */
function createRedis(options: { proposal?: boolean; markerTaken?: boolean } = {}) {
  const { proposal = true, markerTaken = false } = options;
  const markers = new Set<string>();
  const ops: string[] = [];

  const pipeline = {
    zadd: () => pipeline,
    hset: () => pipeline,
    expire: () => pipeline,
    zrem: () => pipeline,
    del: () => pipeline,
    async exec() {
      return [];
    },
  };

  const redis = {
    async hgetall(key: string) {
      if (!proposal) return {};
      if (key.includes(CREATOR.toLowerCase())) {
        return { partner: JOINER, gameType: '3', tierId: '1', role: 'creator', roleSince: '1' };
      }
      return {};
    },
    async set(key: string) {
      if (markerTaken || markers.has(key)) return null;
      markers.add(key);
      return 'OK';
    },
    pipeline() {
      ops.push('pipeline');
      return pipeline;
    },
  };

  return { redis: redis as unknown as Redis, markers, ops };
}

function sessions() {
  const sent: Array<{ address: string; message: ServerMessage }> = [];
  return {
    sent,
    api: {
      notifyPlayer: (address: `0x${string}`, message: ServerMessage) => {
        sent.push({ address, message });
        return true;
      },
    },
  };
}

const createdArgs = {
  intentId: 77n,
  player: CREATOR,
  gameType: 3,
  tier: 1,
  amount: 1_000_000n,
  expiresAt: 1_800_000_000n,
};

describe('handleIntentEvent — the rule lives in one place, so it is tested in one place', () => {
  it('a created intent wakes the opponent, because that event proves it is mined', async () => {
    // ADR-0026: the joiner cannot sign until the creator's intent exists on-chain.
    // Deleting this call from the module once made 959 tests pass, so this test is
    // the only thing standing between the rule and a silent removal.
    const { redis } = createRedis();
    const spy = sessions();

    await handleIntentEvent(redis, spy.api, 'DuelIntentCreated', createdArgs, log);

    expect(spy.sent).toHaveLength(1);
    expect(spy.sent[0]?.address).toBe(JOINER);
    expect(spy.sent[0]?.message.type).toBe('match:join_ready');
  });

  it('with a numeric tier and a string intent id in the payload', async () => {
    const { redis } = createRedis();
    const spy = sessions();

    await handleIntentEvent(redis, spy.api, 'DuelIntentCreated', createdArgs, log);

    const first = spy.sent[0] as { message: { payload: Record<string, unknown> } };
    const payload = first.message.payload;
    expect(payload.tier).toBe(1);
    expect(payload.intentId).toBe('77');
  });

  it('a consumed, cancelled or expired intent never wakes anybody', async () => {
    // Those three end an intent; waking the opponent would invite them to sign
    // something that no longer exists.
    for (const name of ['DuelIntentConsumed', 'DuelIntentCancelled', 'DuelIntentExpired']) {
      const { redis } = createRedis();
      const spy = sessions();

      await handleIntentEvent(redis, spy.api, name, createdArgs, log);

      expect(spy.sent, name).toHaveLength(0);
    }
  });

  it('a reorg does not wake anybody, because the log no longer exists', async () => {
    const { redis } = createRedis();
    const spy = sessions();

    await handleIntentEvent(redis, spy.api, 'DuelIntentCreated', createdArgs, {
      removed: true,
    } as Log);

    expect(spy.sent).toHaveLength(0);
  });

  it('an event name that is not an intent event is ignored', async () => {
    const { redis } = createRedis();
    const spy = sessions();

    await handleIntentEvent(redis, spy.api, 'DuelCreated', createdArgs, log);

    expect(spy.sent).toHaveLength(0);
  });
});
