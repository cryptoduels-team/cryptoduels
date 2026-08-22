/**
 * SIWE nonce generation and management — Redis-backed with in-memory fallback.
 *
 * Nonces are single-use, time-limited (5 minutes), and stored in Redis.
 * When Redis is unavailable, falls back to an in-memory Map.
 * TTL handles expiry automatically — no cleanup timer needed.
 * GETDEL provides atomic consume (anti-replay).
 *
 * Key format: `siwe:nonce:{nonce}` — the nonce value IS the key.
 * TTL: 300 seconds (5 minutes).
 */

import { randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';

const NONCE_TTL_SECONDS = 300; // 5 minutes
const NONCE_KEY_PREFIX = 'siwe:nonce:';

interface MemoryEntry {
  expiresAt: number;
}

export class NonceManager {
  private readonly redis: Redis | null;
  private readonly memory = new Map<string, MemoryEntry>();

  constructor(redis: Redis | null) {
    this.redis = redis;
  }

  /** Generate a new random nonce (32 hex characters) and store with TTL */
  async generate(): Promise<string> {
    const nonce = randomBytes(16).toString('hex');
    if (this.redis) {
      await this.redis.set(`${NONCE_KEY_PREFIX}${nonce}`, '1', 'EX', NONCE_TTL_SECONDS);
    } else {
      // Prune expired entries so the fallback Map does not grow unbounded
      // when connections generate nonces they never consume (Redis TTL is
      // the live-expiry counterpart; in-memory has none).
      const now = Date.now();
      for (const [key, entry] of this.memory) {
        if (entry.expiresAt <= now) this.memory.delete(key);
      }
      this.memory.set(nonce, { expiresAt: now + NONCE_TTL_SECONDS * 1000 });
    }
    return nonce;
  }

  /**
   * Atomically consume a nonce — GETDEL returns value AND deletes in one op.
   * Returns the stored value if valid, null if expired/already used.
   */
  async consume(nonce: string): Promise<string | null> {
    if (this.redis) {
      return this.redis.getdel(`${NONCE_KEY_PREFIX}${nonce}`);
    }
    const entry = this.memory.get(nonce);
    if (!entry || entry.expiresAt <= Date.now()) {
      this.memory.delete(nonce);
      return null;
    }
    this.memory.delete(nonce);
    return '1';
  }

  /** Check if a nonce exists (without consuming) */
  async has(nonce: string): Promise<boolean> {
    if (this.redis) {
      const val = await this.redis.exists(`${NONCE_KEY_PREFIX}${nonce}`);
      return val === 1;
    }
    const entry = this.memory.get(nonce);
    return entry != null && entry.expiresAt > Date.now();
  }

  get size(): number {
    if (this.redis) {
      return 0; // Redis manages memory
    }
    return this.memory.size;
  }
}
