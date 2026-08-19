/**
 * PubSub test helpers — create mock Redis pub/sub pairs using ioredis-mock.
 *
 * ioredis-mock shares pub/sub state between instances created in the same process,
 * enabling broadcast and per-player channels to work between publisher and subscriber.
 */
import type { Redis as RedisClient } from 'ioredis';
import Redis from 'ioredis-mock';

export interface PubSubSetup {
  pub: RedisClient;
  sub: RedisClient;
  cleanup: () => Promise<void>;
}

/**
 * Create a publisher/subscriber pair backed by ioredis-mock.
 * Both clients share the same in-memory store, so pub/sub works between them.
 *
 * NOTE: ioredis-mock does NOT require/connect — it works immediately.
 * Calling .connect() will throw "Redis is already connecting/connected".
 */
export async function createMockPubSubSetup(): Promise<PubSubSetup> {
  const pub = new Redis();
  const sub = new Redis();

  // ioredis-mock is immediately ready — no connect() needed.
  // Connect would throw "Redis is already connecting/connected".

  return {
    pub,
    sub,
    cleanup: async () => {
      await Promise.allSettled([pub.quit(), sub.quit()]);
    },
  };
}
