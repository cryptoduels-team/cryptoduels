/**
 * PubSub test helpers — create mock Redis pub/sub pairs using the BDD
 * mock Redis hub-module-level pub/sub.
 *
 * The module-level hub shares state between instances created in the same
 * process, enabling broadcast and per-player channels to work between
 * publisher and subscriber.
 */

import type { Redis as RedisClient } from 'ioredis';
import { createBDDMockRedis } from '../../apps/worker/tests/bdd-mock-redis.js';

export interface PubSubSetup {
  pub: RedisClient;
  sub: RedisClient;
  cleanup: () => Promise<void>;
}

/**
 * Create a publisher/subscriber pair backed by the BDD mock Redis
 * hub-module-level pub/sub system.
 * Both clients share the same in-memory store, so pub/sub works between them.
 *
 * NOTE: createBDDMockRedis does NOT require/connect — it works immediately.
 */
export async function createMockPubSubSetup(): Promise<PubSubSetup> {
  const pub = createBDDMockRedis() as unknown as RedisClient;
  const sub = createBDDMockRedis() as unknown as RedisClient;

  return {
    pub,
    sub,
    cleanup: async () => {
      await Promise.allSettled([pub.quit(), sub.quit()]);
    },
  };
}
