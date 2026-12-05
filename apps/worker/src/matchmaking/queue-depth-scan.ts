/**
 * SCAN-loop helpers for RedisMatchmakingQueue — split out of redis-queue.ts
 * to keep the orchestrator under the 400-line cap (GGA finding 2026-12-05,
 * same seam as tech-debt/worker/redis-queue-file-size: keys/lua/commands
 * already live in their own modules; the depth-scan does too now).
 *
 * Pure on this module's contract: functions take the redis client, return
 * counts, launch no timers and own no state.
 */

import type { RedisWithMatchmakingCommands } from './redis-queue-commands.js';
import { PREFIX } from './redis-queue-keys.js';

/**
 * Sum ZCARD over every queue key, SCAN-batched (COUNT 100 per iteration).
 * Errors inside a pipeline entry are skipped, not thrown: a transient key
 * failure must not make the health endpoint lie about depth by crashing.
 */
export async function sumQueueDepths(redis: RedisWithMatchmakingCommands): Promise<number> {
  let total = 0;
  let cursor = '0';
  do {
    const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', `${PREFIX}:queue:*`, 'COUNT', 100);
    cursor = nextCursor;
    const pipeline = redis.pipeline();
    for (const key of keys) pipeline.zcard(key);
    const results = await pipeline.exec();
    if (results) {
      for (const [err, count] of results) {
        if (!err && typeof count === 'number') total += count;
      }
    }
  } while (cursor !== '0');
  return total;
}
