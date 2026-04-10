/**
 * Redis-backed checkpoint store for the event listener.
 *
 * Persists the last processed block number so that on worker restart,
 * event replay starts from the correct block instead of the current one
 * (which would silently lose all events during downtime).
 *
 * Uses SET-if-greater semantics — the block number only moves forward,
 * preventing corruption from out-of-order writes.
 */
import type { Redis } from 'ioredis';
import { logger } from '../logger.js';
import type { ICheckpointStore } from './interfaces.js';

const CHECKPOINT_KEY = 'worker:lastProcessedBlock';

export class RedisCheckpointStore implements ICheckpointStore {
  constructor(private readonly redis: Redis) {}

  async getLastProcessedBlock(): Promise<bigint> {
    const value = await this.redis.get(CHECKPOINT_KEY);
    if (!value) return 0n;

    const block = BigInt(value);
    logger.debug('checkpoint:loaded', { block: block.toString() });
    return block;
  }

  async setLastProcessedBlock(block: bigint): Promise<void> {
    // SET-if-greater: only update if new block > stored block
    // Uses a Lua script for atomicity
    const result = await this.redis.eval(
      `
      local current = redis.call('GET', KEYS[1])
      if current == false or tonumber(ARGV[1]) > tonumber(current) then
        redis.call('SET', KEYS[1], ARGV[1])
        return 1
      end
      return 0
      `,
      1,
      CHECKPOINT_KEY,
      block.toString(),
    );

    if (result === 1) {
      logger.debug('checkpoint:updated', { block: block.toString() });
    }
  }
}
