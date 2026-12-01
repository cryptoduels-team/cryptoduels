/**
 * Wire-level test for the pairing Lua scripts.
 *
 * Why this file exists: the unit tests for these scripts use a fake that
 * re-implements the script logic in JavaScript. That makes their assertions
 * tautological — the fake and the script share the same premise, so a broken
 * script passes. Twice now that cost us: an ARGV mismatch that would have frozen
 * every human pairing, and a guard that asked "is this player in a duel?" when the
 * pairing puts both players there by design, which meant the sweeper restored
 * nobody.
 *
 * So the scripts are executed for real against Redis here. If no server is
 * reachable the suite skips cleanly: the CI image without Redis still passes, and
 * a developer with Memurai running gets the real check.
 */

import { randomUUID } from 'node:crypto';
import { Socket } from 'node:net';
import type { GameType } from '@cryptoduels/shared/types/duel';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PENDING_MATCH_TTL_MS, pendingMatchKey } from './pending-match.js';
import { decodeProposalKey, PENDING_SWEEP_KEY } from './pending-sweep.js';
import { DUEL_KEY, INDUEL_KEY, PLAYER_KEY, QUEUE_KEY } from './redis-queue-keys.js';
import { REQUEUE_PAIR_LUA, requeuePair } from './requeue-pair.js';

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';

async function probeRedis(): Promise<boolean> {
  const url = new URL(REDIS_URL);
  return new Promise((resolve) => {
    const socket = new Socket();
    const fail = () => {
      socket.destroy();
      resolve(false);
    };
    socket.setTimeout(800);
    socket.once('error', fail);
    socket.once('timeout', fail);
    socket.connect(Number(url.port || 6379), url.hostname, () => {
      socket.end();
      resolve(true);
    });
  });
}

const REDIS_AVAILABLE = await probeRedis();
const describeIfRedis = REDIS_AVAILABLE ? describe : describe.skip;

if (!REDIS_AVAILABLE) {
  console.warn(
    `[wire] Redis not reachable at ${REDIS_URL} — skipping the pairing Lua script tests.`,
  );
}

const runId = randomUUID().slice(0, 6);
const addr = (suffix: string) => `0x${suffix.padStart(40, '0')}` as `0x${string}`;
const TIER = 1;
const GAME: GameType = 3;

describeIfRedis(`Wire-level — requeue-pair Lua (run ${runId})`, () => {
  let redis: Redis;

  beforeAll(() => {
    redis = new Redis(REDIS_URL);
  });

  afterAll(async () => {
    await redis.quit();
  });

  beforeEach(async () => {
    const keys = await redis.keys('cryptoduels:mm:*');
    if (keys.length > 0) await redis.del(...keys);
  });

  /**
   * Simulates exactly what the pairing script leaves behind: both players in the
   * in-duel set, a duel hash pointing at each other, a proposal each, and a sweep
   * entry carrying both original scores.
   */
  async function seedAbandonedPair(p1: `0x${string}`, p2: `0x${string}`, s1: number, s2: number) {
    await redis.sadd(INDUEL_KEY, p1, p2);
    await redis.hset(DUEL_KEY(p1), { partner: p2, tierId: String(TIER), gameType: String(GAME) });
    await redis.hset(DUEL_KEY(p2), { partner: p1, tierId: String(TIER), gameType: String(GAME) });
    await redis.hset(pendingMatchKey(p1), {
      partner: p2,
      tierId: String(TIER),
      gameType: String(GAME),
      role: 'creator',
      roleSince: String(s1),
    });
    await redis.hset(pendingMatchKey(p2), {
      partner: p1,
      tierId: String(TIER),
      gameType: String(GAME),
      role: 'joiner',
      roleSince: String(s2),
    });
    await redis.zadd(PENDING_SWEEP_KEY, Date.now() - 1_000, [p1, p2, TIER, GAME, s1, s2].join(':'));
  }

  it('restores both players at their original scores (the case that was broken)', async () => {
    const p1 = addr('a1');
    const p2 = addr('a2');
    await seedAbandonedPair(p1, p2, 1_700_000_000_000, 1_700_000_000_500);

    const restored = await requeuePair(redis, {
      player1: p1,
      score1: 1_700_000_000_000,
      player2: p2,
      score2: 1_700_000_000_500,
      tierId: TIER,
      gameType: GAME,
      playerKeyTtlSeconds: 600,
    });

    expect(restored).toBe(2);
    const queue = QUEUE_KEY(TIER, GAME);
    expect(await redis.zscore(queue, p1)).toBe('1700000000000');
    expect(await redis.zscore(queue, p2)).toBe('1700000000500');
    // The in-duel marks belong to this pairing and must be gone.
    expect(await redis.sismember(INDUEL_KEY, p1)).toBe(0);
    expect(await redis.sismember(INDUEL_KEY, p2)).toBe(0);
    // No stale proposal survives.
    expect(await redis.exists(pendingMatchKey(p1))).toBe(0);
    expect(await redis.exists(pendingMatchKey(p2))).toBe(0);
  });

  it('leaves a player alone when their duel partner is someone else', async () => {
    const p1 = addr('b1');
    const p2 = addr('b2');
    const other = addr('b3');
    await seedAbandonedPair(p1, p2, 1_000, 2_000);
    // p1 is actually duelling `other` now: a stale proposal must not touch them.
    await redis.hset(DUEL_KEY(p1), { partner: other });

    const restored = await redis.eval(
      REQUEUE_PAIR_LUA,
      9,
      INDUEL_KEY,
      QUEUE_KEY(TIER, GAME),
      PLAYER_KEY(p1),
      QUEUE_KEY(TIER, GAME),
      PLAYER_KEY(p2),
      DUEL_KEY(p1),
      DUEL_KEY(p2),
      pendingMatchKey(p1),
      pendingMatchKey(p2),
      p1,
      '1000',
      p2,
      '2000',
      String(TIER),
      String(GAME),
      '600',
    );

    expect(Number(restored)).toBe(1);
    expect(await redis.zscore(QUEUE_KEY(TIER, GAME), p1)).toBeNull();
    expect(await redis.zscore(QUEUE_KEY(TIER, GAME), p2)).toBe('2000');
    // The real duel's mark must survive: announcing them as free would be a bug.
    expect(await redis.sismember(INDUEL_KEY, p1)).toBe(1);
    expect(await redis.hget(DUEL_KEY(p1), 'partner')).toBe(other);
  });

  it('expires the player key so a restored player cannot linger forever', async () => {
    const p1 = addr('c1');
    const p2 = addr('c2');
    await seedAbandonedPair(p1, p2, 1_000, 2_000);

    await requeuePair(redis, {
      player1: p1,
      score1: 1_000,
      player2: p2,
      score2: 2_000,
      tierId: TIER,
      gameType: GAME,
      playerKeyTtlSeconds: 600,
    });

    const ttl = await redis.ttl(PLAYER_KEY(p1));
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(600);
  });

  it('a second identical run restores nobody, which is what makes the sweep idempotent', async () => {
    const p1 = addr('d1');
    const p2 = addr('d2');
    await seedAbandonedPair(p1, p2, 1_000, 2_000);
    const args = {
      player1: p1,
      score1: 1_000,
      player2: p2,
      score2: 2_000,
      tierId: TIER,
      gameType: GAME,
      playerKeyTtlSeconds: 600,
    };

    const first = await requeuePair(redis, args);
    const second = await requeuePair(redis, args);

    expect(first).toBe(2);
    // Already free and already queued at that score: the second pass changes
    // nothing, so a replicating worker cannot double-count.
    expect(second).toBe(2);
    expect(await redis.zcard(QUEUE_KEY(TIER, GAME))).toBe(2);
  });

  it('the sweep member survives a round trip through the real key format', async () => {
    const p1 = addr('e1');
    const p2 = addr('e2');
    await seedAbandonedPair(p1, p2, 1_000, 2_000);

    const members = await redis.zrange(PENDING_SWEEP_KEY, '-inf', '+inf', 'BYSCORE');
    const decoded = decodeProposalKey(members[0] as string);

    expect(decoded).toEqual({
      player1: p1,
      player2: p2,
      tierId: TIER,
      gameType: GAME,
      score1: 1_000,
      score2: 2_000,
    });
    // ADR-0040: the pending-proposal window is 90s — longer than the tier-1
    // queue timeout, shorter than the 600s on-chain queue entry TTL.
    expect(PENDING_MATCH_TTL_MS).toBe(90_000);
    expect(PENDING_MATCH_TTL_MS).toBeLessThan(600_000);
    expect(PENDING_MATCH_TTL_MS).toBeGreaterThan(30_000);
  });
});
