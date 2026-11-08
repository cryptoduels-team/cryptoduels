/**
 * Idempotency key saga — the Redis Set path, on a real Redis.
 *
 * `saga:processed-events` is what stops the same on-chain event from creating a
 * duel twice: two events, two duels, two operator transactions and two pots
 * escrowed for one match. The key is written with a 7-day TTL, removed when the
 * saga compensates, and every read must degrade to the in-memory set if Redis is
 * unreachable — otherwise an outage would silently disable deduplication.
 *
 * Run: pnpm wire:redis start && pnpm --filter worker test:integration
 */

import type { Redis } from 'ioredis';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { probeWireRedis, useWireRedis } from '../../../test-support/redis-wire.js';
import { COIN_FLIP, TIER_1 } from '../../__tests__/factories/constants.js';
import { createDuelSaga, resetProcessedEventKeys } from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

const PROCESSED_KEY = 'saga:processed-events';
const TTL_BASE_SECONDS = 7 * 24 * 3600;
const TTL_JITTER_SECONDS = 3;

const available = await probeWireRedis();

/**
 * The real client with its Set commands failing: what a Redis outage looks like
 * to this code, without breaking the client's own lifecycle methods.
 */
const unavailableRedis = (real: Redis): Redis =>
  new Proxy(real, {
    get: (target, prop, receiver) =>
      ['sismember', 'sadd', 'srem'].includes(String(prop))
        ? async () => {
            throw new Error('Redis unavailable');
          }
        : prop === 'pipeline'
          ? () => {
              // pipeline() is synchronous in ioredis: it must throw, not reject.
              throw new Error('Redis unavailable');
            }
          : Reflect.get(target, prop, receiver),
  });

const compensatedMatchmaking = () => ({
  clearDuel: vi.fn().mockResolvedValue(undefined),
  addPlayer: vi.fn().mockResolvedValue({ success: true }),
  getPlayerQueueInfo: vi.fn().mockResolvedValue(null),
  removePlayer: vi.fn().mockResolvedValue(true),
});

describe.skipIf(!available)('Idempotency key saga — Redis path (wire)', () => {
  const wire = useWireRedis();

  beforeEach(() => {
    resetProcessedEventKeys();
  });

  it('records the event key in Redis so a replay cannot create a second duel', async () => {
    const redis = wire();
    const deps = makeDeps({ redis: redis as never });
    const eventKey = '0xaaa:0';

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps, { eventKey });

    expect(await redis.sismember(PROCESSED_KEY, eventKey)).toBe(1);
  });

  it('sets a 7-day TTL, with jitter, on the processed-events set', async () => {
    const redis = wire();
    const deps = makeDeps({ redis: redis as never });

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps, { eventKey: '0xaaa:0' });

    const ttl = await redis.ttl(PROCESSED_KEY);
    expect(ttl).toBeGreaterThanOrEqual(TTL_BASE_SECONDS);
    expect(ttl).toBeLessThanOrEqual(TTL_BASE_SECONDS + TTL_JITTER_SECONDS);
  });

  it('runs the saga once per event key and skips the replay', async () => {
    const redis = wire();
    const deps = makeDeps({ redis: redis as never });
    const eventKey = '0xaaa:0';

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps, { eventKey });
    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps, { eventKey });

    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);
  });

  it('creates one duel when two sagas claim the same event key at the same time', async () => {
    const redis = wire();
    const deps = makeDeps({ redis: redis as never });
    const eventKey = '0xrace:0';

    // Both reach the gate before either writes: only the SADD reply decides.
    await Promise.all([
      createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps, { eventKey }),
      createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps, { eventKey }),
    ]);

    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);
  });

  it('lets different event keys through independently', async () => {
    const redis = wire();
    const deps = makeDeps({ redis: redis as never });

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps, { eventKey: '0xaaa:0' });
    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps, { eventKey: '0xbbb:1' });

    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
    expect(await wire().scard(PROCESSED_KEY)).toBe(2);
  });

  it('does not touch Redis when the caller supplies no event key', async () => {
    const redis = wire();
    const deps = makeDeps({ redis: redis as never });

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);
    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(2);
    expect(await redis.exists(PROCESSED_KEY)).toBe(0);
  });

  it('removes the key when the saga compensates, so a retry may run again', async () => {
    const redis = wire();
    const deps = makeDeps({
      redis: redis as never,
      matchmaking: compensatedMatchmaking() as never,
    });
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValueOnce(new Error('tx reverted'));

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps, { eventKey: '0xfail:0' });

    expect(await redis.sismember(PROCESSED_KEY, '0xfail:0')).toBe(0);
  });

  it('does not throw when the compensation fails to clean the key', async () => {
    const redis = wire();
    const deps = makeDeps({
      redis: redis as never,
      matchmaking: compensatedMatchmaking() as never,
    });
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValueOnce(new Error('tx reverted'));

    await expect(
      createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps, { eventKey: '0xfail-srem:0' }),
    ).resolves.toBeUndefined();
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);
  });

  it('falls back to the in-memory set when Redis is unreachable', async () => {
    const deps = makeDeps({ redis: unavailableRedis(wire()) as never });
    const eventKey = '0xfallback:0';

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps, { eventKey });
    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps, { eventKey });

    // The outage must not disable deduplication: the second call is still a replay.
    expect(deps.duelCreator.createDuel).toHaveBeenCalledTimes(1);
  });
});
