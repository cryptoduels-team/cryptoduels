/**
 * Idempotency Redis — integration-style tests for saga deduplication
 * using a mock Redis Set (SISMEMBER/SADD/SREM/EXPIRE).
 *
 * These tests exercise the Redis code path in create-duel-saga.ts
 * by providing a mock Redis via deps.redis.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import {
  createDuelSaga,
  resetProcessedEventKeys,
} from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

// ── Mock Redis helper ──────────────────────────────────────────────────

function createMockRedis() {
  const members = new Set<string>();

  return {
    members,
    sismember: vi.fn(async (_key: string, member: string) => {
      return members.has(member) ? 1 : 0;
    }),
    sadd: vi.fn(async (_key: string, member: string) => {
      members.add(member);
      return 1;
    }),
    srem: vi.fn(async (_key: string, member: string) => {
      members.delete(member);
      return 1;
    }),
    expire: vi.fn(async () => 1),
  };
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('Idempotency Redis (IDEMP.REDIS)', () => {
  let mockRedis: ReturnType<typeof createMockRedis>;

  beforeEach(() => {
    resetProcessedEventKeys();
    mockRedis = createMockRedis();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('IDEMP.REDIS.1 — duplicate eventKey skipped (SISMEMBER returns 1)', async () => {
    const deps = makeDeps({ redis: mockRedis as never });
    const match = makeMatch();
    const eventKey = '0xaaa:0';

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

    // Only first call executes — second is deduped via Redis
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);
    expect(mockRedis.sismember).toHaveBeenCalledTimes(2);
  });

  it('IDEMP.REDIS.2 — different eventKeys both proceed', async () => {
    const deps = makeDeps({ redis: mockRedis as never });
    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '0xaaa:0' });
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '0xbbb:1' });

    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
  });

  it('IDEMP.REDIS.3 — eventKey format is txHash:logIndex', async () => {
    const deps = makeDeps({ redis: mockRedis as never });
    const match = makeMatch();

    const txHash = '0xaaa';
    const logIndex = 42;
    const eventKey = `${txHash}:${logIndex}`;

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });

    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);
    expect(mockRedis.sismember).toHaveBeenCalledWith(
      'saga:processed-events',
      eventKey,
    );
  });

  it('IDEMP.REDIS.4 — SADD called after first eventKey', async () => {
    const deps = makeDeps({ redis: mockRedis as never });
    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey: '0xaaa:0' });

    expect(mockRedis.sadd).toHaveBeenCalledWith(
      'saga:processed-events',
      '0xaaa:0',
    );
  });

  it('IDEMP.REDIS.5 — no eventKey → always executes, no Redis calls', async () => {
    const deps = makeDeps({ redis: mockRedis as never });
    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps);

    expect(mockRedis.sismember).not.toHaveBeenCalled();
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
  });

  it('IDEMP.REDIS.6 — eventKey removed on saga failure (allows retry)', async () => {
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
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValueOnce(
      new Error('tx reverted'),
    );

    const match = makeMatch();
    const eventKey = '0xfail:0';

    // First call fails → compensates and removes eventKey via SREM
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    expect(mockRedis.srem).toHaveBeenCalledWith(
      'saga:processed-events',
      eventKey,
    );

    // Second call with same key → should execute (key was removed)
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
  });

  it('IDEMP.REDIS.7 — Redis error falls back to in-memory Set', async () => {
    mockRedis.sismember.mockRejectedValue(new Error('Redis down'));
    const deps = makeDeps({ redis: mockRedis as never });
    const match = makeMatch();
    const eventKey = '0xfallback:0';

    // First call: Redis fails → in-memory Set → executes
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);

    // Second call: in-memory Set has key → deduped
    await createDuelSaga(match, COIN_FLIP, TIER_1, deps, { eventKey });
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);
  });
});
