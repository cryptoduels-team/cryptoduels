/**
 * Idempotency key saga — verify saga uses Redis Set
 * for eventKey deduplication (SISMEMBER/SADD/SREM/EXPIRE).
 *
 * When deps.redis is provided the saga calls Redis Set commands
 * instead of the in-memory processedEventKeys Set.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, TIER_1 } from '../../__tests__/factories/constants.js';
import { createDuelSaga, resetProcessedEventKeys } from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

// ── Mock Redis helper ──────────────────────────────────────────────────

type MockRedisCommands = {
  sismember: ReturnType<typeof vi.fn>;
  sadd: ReturnType<typeof vi.fn>;
  srem: ReturnType<typeof vi.fn>;
  expire: ReturnType<typeof vi.fn>;
};

function createMockRedis(): MockRedisCommands & {
  members: Set<string>;
  sismemberCalls: Array<[key: string, member: string]>;
  saddCalls: Array<[key: string, member: string]>;
  sremCalls: Array<[key: string, member: string]>;
  expireCalls: Array<[key: string, ttl: number]>;
} {
  const members = new Set<string>();
  const sismemberCalls: Array<[string, string]> = [];
  const saddCalls: Array<[string, string]> = [];
  const sremCalls: Array<[string, string]> = [];
  const expireCalls: Array<[string, number]> = [];

  const mock = {
    members,
    sismemberCalls,
    saddCalls,
    sremCalls,
    expireCalls,
    sismember: vi.fn(async (key: string, member: string) => {
      sismemberCalls.push([key, member]);
      return members.has(member) ? 1 : 0;
    }),
    sadd: vi.fn(async (key: string, member: string) => {
      saddCalls.push([key, member]);
      members.add(member);
      return 1;
    }),
    srem: vi.fn(async (key: string, member: string) => {
      sremCalls.push([key, member]);
      members.delete(member);
      return 1;
    }),
    expire: vi.fn(async (_key: string, ttl: number) => {
      expireCalls.push([_key, ttl]);
      return 1;
    }),
    pipeline: vi.fn(() => ({
      sadd: vi.fn((key: string, member: string) => {
        saddCalls.push([key, member]);
        members.add(member);
        // Return pipeline for chaining
        return pipelineObj;
      }),
      expire: vi.fn((_key: string, ttl: number) => {
        expireCalls.push([_key, ttl]);
        return pipelineObj;
      }),
      exec: vi.fn(async () => {
        return [] as Array<[Error | null, unknown]>;
      }),
    })),
  };

  const pipelineObj = {
    sadd: mock.pipeline().sadd as ReturnType<typeof vi.fn>,
    expire: mock.pipeline().expire as ReturnType<typeof vi.fn>,
    exec: vi.fn(async () => [] as Array<[Error | null, unknown]>),
  };

  // Fix: make pipeline return the actual pipelineObj
  function makePipeline() {
    const p = {
      sadd: vi.fn((key: string, member: string) => {
        saddCalls.push([key, member]);
        members.add(member);
        return p;
      }),
      expire: vi.fn((_key: string, ttl: number) => {
        expireCalls.push([_key, ttl]);
        return p;
      }),
      exec: vi.fn(async () => {
        return [] as Array<[Error | null, unknown]>;
      }),
    };
    return p;
  }

  mock.pipeline = vi.fn(makePipeline);

  return mock;
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('Idempotency Key Saga — Redis path (IKS.REDIS)', () => {
  let mockRedis: ReturnType<typeof createMockRedis>;

  beforeEach(() => {
    resetProcessedEventKeys();
    mockRedis = createMockRedis();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('IKS.REDIS.1 — SISMEMBER called with correct key and eventKey', async () => {
    const deps = makeDeps({ redis: mockRedis as never });
    const match = makeMatch();
    const eventKey = '0xaaa:0';

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

    expect(mockRedis.sismember).toHaveBeenCalledWith('saga:processed-events', eventKey);
  });

  it('IKS.REDIS.2 — SADD called via pipeline to mark eventKey as processed', async () => {
    const deps = makeDeps({ redis: mockRedis as never });
    const match = makeMatch();
    const eventKey = '0xaaa:0';

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

    expect(mockRedis.saddCalls).toContainEqual(['saga:processed-events', eventKey]);
    expect(mockRedis.sadd).not.toHaveBeenCalled(); // SADD goes through pipeline
  });

  it('IKS.REDIS.3 — SREM called on compensation failure (createDuel rejects)', async () => {
    const queue = {
      clearDuel: vi.fn().mockResolvedValue(undefined),
      addPlayer: vi.fn().mockResolvedValue({ success: true }),
      getPlayerQueueInfo: vi.fn().mockResolvedValue(null),
      removePlayer: vi.fn().mockResolvedValue(true),
    };
    const deps = makeDeps({
      redis: mockRedis as never,
      matchmaking: queue as never,
    });
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValueOnce(new Error('tx reverted'));

    const match = makeMatch();
    const eventKey = '0xfail:0';

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

    expect(mockRedis.srem).toHaveBeenCalledWith('saga:processed-events', eventKey);
  });

  it('IKS.REDIS.4 — EXPIRE called via pipeline with jittered TTL after SADD', async () => {
    const deps = makeDeps({ redis: mockRedis as never });
    const match = makeMatch();
    const eventKey = '0xaaa:0';

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

    // withJitter adds 0..3s to base TTL — accept range >= base
    const expectedKey = 'saga:processed-events';
    const expectedTtlBase = 7 * 24 * 3600; // 604800
    const expireCall = mockRedis.expireCalls.find((call) => call[0] === expectedKey);
    expect(expireCall).toBeDefined();
    if (!expireCall) return;
    expect(expireCall[1]).toBeGreaterThanOrEqual(expectedTtlBase);
    expect(expireCall[1]).toBeLessThanOrEqual(expectedTtlBase + 3);
    expect(mockRedis.expire).not.toHaveBeenCalled(); // EXPIRE goes through pipeline
  });

  it('IKS.REDIS.5 — duplicate eventKey via Redis SISMEMBER skips execution', async () => {
    const deps = makeDeps({ redis: mockRedis as never });
    const match = makeMatch();
    const eventKey = '0xaaa:0';

    // First call: SISMEMBER returns 0 → SADD → executes
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);

    // Second call: SISMEMBER returns 1 → deduped
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);
  });

  it('IKS.REDIS.6 — different eventKeys both proceed', async () => {
    const deps = makeDeps({ redis: mockRedis as never });
    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '0xaaa:0' });
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '0xbbb:1' });

    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
  });

  it('IKS.REDIS.7 — no eventKey → no Redis calls, always executes', async () => {
    const deps = makeDeps({ redis: mockRedis as never });
    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    expect(mockRedis.sismember).not.toHaveBeenCalled();
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
  });

  it('IKS.REDIS.8 — sismember rejects → falls back to in-memory Set', async () => {
    mockRedis.sismember.mockRejectedValue(new Error('Redis unavailable'));
    const deps = makeDeps({ redis: mockRedis as never });
    const match = makeMatch();
    const eventKey = '0xfallback:0';

    // First call: Redis fails → fallback to in-memory Set → executes
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);

    // Second call: in-memory Set has the key → deduped
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);
  });

  it('IKS.REDIS.9 — sadd rejects → falls back to in-memory Set', async () => {
    mockRedis.sadd.mockRejectedValue(new Error('Redis unavailable'));
    const deps = makeDeps({ redis: mockRedis as never });
    const match = makeMatch();
    const eventKey = '0xfallback-sadd:0';

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);

    // In-memory Set has the key from fallback → deduped
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);
  });

  it('IKS.REDIS.10 — srem rejects → compensate still runs (no throw)', async () => {
    const queue = {
      clearDuel: vi.fn().mockResolvedValue(undefined),
      addPlayer: vi.fn().mockResolvedValue({ success: true }),
      getPlayerQueueInfo: vi.fn().mockResolvedValue(null),
      removePlayer: vi.fn().mockResolvedValue(true),
    };
    mockRedis.srem.mockRejectedValueOnce(new Error('Redis unavailable'));
    const deps = makeDeps({
      redis: mockRedis as never,
      matchmaking: queue as never,
    });
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValueOnce(new Error('tx reverted'));

    const match = makeMatch();
    const eventKey = '0xfail-srem:0';

    // Should NOT throw — srem rejection is caught, compensate runs
    await expect(
      createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey }),
    ).resolves.toBeUndefined();
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);
  });
});
