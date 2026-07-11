/**
 * Redis-backed per-player mutex — prevents race conditions in multi-instance deployments.
 *
 * Uses SETNX + TTL (single-key lock, NOT Redlock). This is sufficient because:
 * - CryptoDuels uses a single Redis instance (Railway), not a Redis cluster
 * - Lock duration is short (10s) — covers queue join/leave operations
 * - If the worker crashes while holding a lock, TTL ensures automatic release
 *
 * For distributed Redis (cluster/sentinel), upgrade to Redlock algorithm.
 * See: https://redis.io/docs/manual/patterns/distributed-locks/
 */

import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import { logger } from '../logger.js';

const LOCK_PREFIX = 'lock:player:';
const DEFAULT_TTL_MS = 10_000; // 10 seconds

export class PlayerMutex {
  constructor(
    private readonly redis: Redis,
    private readonly ttlMs: number = DEFAULT_TTL_MS,
  ) {}

  /**
   * Acquire a lock for a player address.
   * Returns a release function if acquired, null if the lock is already held.
   *
   * @example
   * const release = await mutex.acquire('0xabc...');
   * if (!release) { return sendError(ws, 'RATE_LIMITED'); }
   * try {
   *   await doWork();
   * } finally {
   *   await release();
   * }
   */
  async acquire(address: `0x${string}`): Promise<(() => Promise<void>) | null> {
    const key = `${LOCK_PREFIX}${address}`;
    const token = randomUUID();

    // SETNX with TTL — atomic acquire
    const result = await this.redis.set(key, token, 'PX', this.ttlMs, 'NX');

    if (result !== 'OK') {
      logger.debug('mutex:contention', { address });
      return null;
    }

    // Return release function (only releases if we still hold the token)
    return async () => {
      // Compare-and-delete via Lua — prevents releasing someone else's lock
      await this.redis.eval(
        `
        if redis.call('GET', KEYS[1]) == ARGV[1] then
          return redis.call('DEL', KEYS[1])
        end
        return 0
        `,
        1,
        key,
        token,
      );
    };
  }

  /**
   * Execute a function while holding the player lock.
   * Throws if the lock cannot be acquired.
   */
  async withLock<T>(address: `0x${string}`, fn: () => Promise<T>): Promise<T> {
    const release = await this.acquire(address);
    if (!release) {
      throw new Error(`Failed to acquire lock for player ${address}`);
    }
    try {
      return await fn();
    } finally {
      try {
        await release();
      } catch (releaseErr) {
        logger.error('mutex:release_failed', {
          address,
          error: releaseErr instanceof Error ? releaseErr.message : String(releaseErr),
        });
        // Lock will auto-expire via TTL — recoverable
      }
    }
  }

  /**
   * Force-remove a player's lock from Redis. Called on disconnect to prevent
   * stale locks from blocking reconnection.
   *
   * WARNING: This bypasses token verification (unlike `release()`). The caller
   * MUST ensure no critical section is in-flight for this player. If a critical
   * section is still running, the lock is removed and a second `acquire()` can
   * succeed, creating a race condition. Only call from the WS close handler
   * after confirming the connection is truly dead.
   *
   * Idempotent: safe to call multiple times. No-op for non-existent players.
   */
  async cleanup(address: `0x${string}`): Promise<void> {
    const key = `${LOCK_PREFIX}${address}`;
    await this.redis.del(key);
  }
}
