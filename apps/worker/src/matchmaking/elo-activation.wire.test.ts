/**
 * ELO activation wire test (odd/tasks/elo-rating-engine.md T3): the REAL
 * rating store feeding the REAL queue — a duel settles, ratings move, and
 * the next join's pairing respects the distance. This is the composition
 * bootstrap-runtime.ts wires (store.ratingSource → queue config); each part
 * is unit-pinned separately, this pins the join.
 *
 * Run: pnpm wire:redis start && pnpm --filter worker test:integration
 */

import type { Redis } from 'ioredis';
import { beforeEach, describe, expect, it } from 'vitest';
import { probeWireRedis, useWireRedis } from '../../test-support/redis-wire.js';
import { RedisRatingStore } from '../rating/rating-engine.js';
import { RedisMatchmakingQueue } from './redis-queue.js';
import { QUEUE_KEY } from './redis-queue-keys.js';
import { addrAAA, addrBBB, addrCCC } from './test-addresses.js';

const available = await probeWireRedis();

describe.skipIf(!available)('elo activation (wire)', () => {
  const wire = useWireRedis();
  let redis: Redis;
  let store: RedisRatingStore;
  let queue: RedisMatchmakingQueue;

  const TIER = 1;
  const QKEY = QUEUE_KEY(TIER, undefined);

  beforeEach(async () => {
    redis = wire();
    store = new RedisRatingStore(redis);
    queue = new RedisMatchmakingQueue(redis, { ratingSource: store.ratingSource });
  });

  it('elo.1 — settled duel moves ratings; distance gates pairing until the window widens', async () => {
    // Seed history: AAA (1500) beat BBB (1500) → AAA 1516, BBB 1484 (K=32).
    // The per-duel idempotency key (rating:applied:{duelId}) is fresh — the
    // wire harness flushes DB 15 before every test.
    await store.updateAfterSettle('elo-activation-duel', addrAAA, addrBBB, addrAAA);
    expect(await store.ratingSource(addrAAA)).toBe(1516);
    expect(await store.ratingSource(addrBBB)).toBe(1484);

    // AAA joins; CCC (1500, no history → fallback) is 16 away — at ~0 wait
    // the window is ~0, so no pair may form.
    await queue.addPlayer(addrAAA, TIER, undefined);
    expect(await queue.tryMatch(TIER, undefined)).toBeNull();

    await queue.addPlayer(addrCCC, TIER, undefined);
    expect(await queue.tryMatch(TIER, undefined)).toBeNull();

    // Backdate AAA's join 10s: window = 2 pts/s × 10s = 20 > 16 → pairs.
    await redis.zadd(QKEY, Date.now() - 10_000, addrAAA);
    const matched = await queue.tryMatch(TIER, undefined);
    expect(matched).not.toBeNull();
    expect([matched?.player1, matched?.player2].sort()).toEqual([addrAAA, addrCCC].sort());
  });

  it('elo.2 — players without history yield undefined (1500 fallback, inert window)', async () => {
    expect(await store.ratingSource(addrCCC)).toBeUndefined();
  });
});
