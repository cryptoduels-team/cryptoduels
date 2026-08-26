/**
 * Redis-backed event deduplication using txHash:logIndex as unique key.
 *
 * Replaces the in-memory EventDedup with a Redis set for durability across
 * worker restarts and multi-instance deployments.
 *
 * @see idempotency-patterns SKILL.md §On-Chain Event Dedup
 */

import type { Redis } from 'ioredis';
import { withJitter } from '@cryptoduels/shared/src/lib/jitter.js';

const EVENT_SET_KEY = 'events:processed';
const EVENT_TTL_SECONDS = 7 * 24 * 3600; // 7 days

export class RedisEventDedup {
  constructor(private readonly redis: Redis) {}

  /**
   * Check if event was already processed.
   * @returns true if duplicate (should skip), false if new (should process)
   */
  async isProcessed(txHash: string, logIndex: number): Promise<boolean> {
    const eventKey = `${txHash}:${logIndex}`;
    const result = await this.redis.sismember(EVENT_SET_KEY, eventKey);
    return result === 1;
  }

  /**
   * Mark event as processed. Renews the 7-day TTL on each insert.
   */
  async markProcessed(txHash: string, logIndex: number): Promise<void> {
    const eventKey = `${txHash}:${logIndex}`;
    await this.redis.sadd(EVENT_SET_KEY, eventKey);
    await this.redis.expire(EVENT_SET_KEY, withJitter(EVENT_TTL_SECONDS));
  }
}
