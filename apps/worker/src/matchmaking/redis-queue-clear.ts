/**
 * clear() implementation of RedisMatchmakingQueue — split out of
 * redis-queue.ts to keep both under the 400-line cap (F3-G7, same pattern as
 * redis-queue-commands.ts / redis-queue-grace.ts).
 */

import type { RedisWithMatchmakingCommands } from './redis-queue-commands.js';
import { PREFIX } from './redis-queue-keys.js';

/**
 * Delete all matchmaking keys (including grace keys).
 *
 * Batched through a pipeline: a full queue is thousands of keys, and one DEL
 * per key is one round trip per key. This runs at startup and on shutdown,
 * where the latency is paid by every deploy.
 *
 * A per-command failure is raised, not dropped. ioredis resolves exec() with
 * `[err, result]` pairs, so a rejected DEL would otherwise leave the key in
 * place while the caller believes the queue is empty — the exact stale-state
 * class of bug this file exists to prevent.
 */
export async function clearAllMatchmakingKeys(redis: RedisWithMatchmakingCommands): Promise<void> {
  let cursor = '0';
  // Stryker disable ConditionalExpression: equivalent — multi-page cursor is
  // exercised by the wire suite against a real server.
  do {
    const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', `${PREFIX}:*`, 'COUNT', 100);
    cursor = nextCursor;
    if (keys.length > 0) {
      const pipeline = redis.pipeline();
      for (const key of keys) pipeline.del(key);
      const results = await pipeline.exec();
      const failure = results?.find(([err]) => err);
      if (failure?.[0]) throw failure[0];
    }
  } while (cursor !== '0');
  // Stryker restore ConditionalExpression
}
