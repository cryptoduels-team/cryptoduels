import type { Redis } from 'ioredis';

const FENCE_PREFIX = 'fence:';

/**
 * Monotonically increasing fencing token via Redis INCR.
 *
 * Use with distributed locks to prevent stale-lock scenarios:
 * the token is checked at the gateway before processing fund operations.
 *
 * @see concurrency-patterns SKILL.md §11
 */
export class FencingToken {
  constructor(private readonly redis: Redis) {}

  /**
   * Atomically increment and return the next token for a resource.
   * @param resource - e.g. "player:0xabc" or "duel:123"
   * @returns BigInt token (1, 2, 3, ...)
   */
  async next(resource: string): Promise<bigint> {
    const key = `${FENCE_PREFIX}${resource}`;
    const token = await this.redis.incr(key);
    return BigInt(token);
  }
}
