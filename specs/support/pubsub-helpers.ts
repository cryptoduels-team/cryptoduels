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
 */
export async function createMockPubSubSetup(): Promise<PubSubSetup> {
  const pub = new Redis();
  const sub = new Redis();

  await Promise.all([pub.connect(), sub.connect()]);

  return {
    pub,
    sub,
    cleanup: async () => {
      await Promise.allSettled([pub.quit(), sub.quit()]);
    },
  };
}