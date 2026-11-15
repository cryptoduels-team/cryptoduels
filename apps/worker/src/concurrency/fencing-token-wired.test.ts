import type { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';
import { createWorkerRuntime } from '../infra/bootstrap-runtime.js';
import type { NonceQueue } from '../operator/nonce-queue.js';
import { FencingToken } from './fencing-token.js';

/**
 * The invariant: with a Redis client the composition root hands out a fencing token,
 * a cross-process mutex and the Redis-backed queue; without one it hands out none of
 * them, because there is no shared clock to fence against.
 *
 * This used to assert on the *text* of `bootstrap.ts` (`toContain('new FencingToken(')`),
 * which is a change detector: a legal refactor that moved the wiring one module deeper
 * turned it red while the system was correct. It now asserts the behaviour, so the
 * refactor is free and a real regression is not.
 */

/** Stands in for the client at the only border the constructors touch. */
function fakeRedis(): Redis {
  return { defineCommand: () => undefined } as unknown as Redis;
}

/** The runtime only arms the queue; the queue itself is not exercised here. */
function fakeNonceQueue() {
  return { setVolumeCap: vi.fn(), attachRedis: vi.fn() } as unknown as NonceQueue;
}

describe('fencing token wiring in the composition root', () => {
  it('hands out a fencing token and a cross-process mutex when Redis exists', () => {
    const runtime = createWorkerRuntime({ redis: fakeRedis(), nonceQueue: fakeNonceQueue() });

    expect(runtime.fencingToken).toBeInstanceOf(FencingToken);
    expect(runtime.playerMutex).not.toBeNull();
  });

  it('hands out no fencing token and no mutex when Redis is absent', () => {
    const runtime = createWorkerRuntime({ redis: null, nonceQueue: fakeNonceQueue() });

    expect(runtime.fencingToken).toBeUndefined();
    expect(runtime.playerMutex).toBeNull();
  });

  it('attaches the Redis handle to the nonce queue when Redis exists, and not otherwise', () => {
    // The queue is built before the client, so without this the in-flight store
    // stays dark: post-crash nonce recovery sweeps nothing and says nothing.
    const withRedisQueue = fakeNonceQueue();
    const redis = fakeRedis();
    createWorkerRuntime({ redis, nonceQueue: withRedisQueue });
    expect(withRedisQueue.attachRedis).toHaveBeenCalledWith(redis);

    const withoutRedisQueue = fakeNonceQueue();
    createWorkerRuntime({ redis: null, nonceQueue: withoutRedisQueue });
    expect(withoutRedisQueue.attachRedis).not.toHaveBeenCalled();
  });
});
