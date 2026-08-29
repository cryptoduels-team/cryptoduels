/**
 * SIWE nonce generation and management — Redis-backed, fail-closed.
 *
 * Nonces are single-use, time-limited (5 minutes), and stored in Redis.
 * D2: when Redis is null, the NonceManager throws — no in-memory Map fallback.
 * TTL handles expiry automatically — no cleanup timer needed.
 * GETDEL provides atomic consume (anti-replay).
 *
 * Key format: `siwe:nonce:{nonce}` — the nonce value IS the key.
 * TTL: 300 seconds (5 minutes).
 *
 * Debt: tech-debts-ask → D2
 */

import { randomBytes } from 'node:crypto';

const NONCE_TTL_SECONDS = 300; // 5 minutes
const NONCE_KEY_PREFIX = 'siwe:nonce:';

export class NonceManager {
  private readonly redis: import('ioredis').Redis | null;

  constructor(redis: import('ioredis').Redis | null) {
    this.redis = redis;
  }

  /** Generate a new random nonce (32 hex characters) and store with TTL */
  async generate(): Promise<string> {
    if (!this.redis) throw new Error('NonceManager requires Redis — service unavailable');
    const nonce = randomBytes(16).toString('hex');
    await this.redis.set(`${NONCE_KEY_PREFIX}${nonce}`, '1', 'EX', NONCE_TTL_SECONDS);
    return nonce;
  }

  /**
   * Atomically consume a nonce — GETDEL returns value AND deletes in one op.
   * Returns the stored value if valid, null if expired/already used.
   */
  async consume(nonce: string): Promise<string | null> {
    if (!this.redis) return null;
    return this.redis.getdel(`${NONCE_KEY_PREFIX}${nonce}`);
  }

  /** Check if a nonce exists (without consuming) */
  async has(nonce: string): Promise<boolean> {
    if (!this.redis) return false;
    const val = await this.redis.exists(`${NONCE_KEY_PREFIX}${nonce}`);
    return val === 1;
  }

  get size(): number {
    return 0; // Redis manages memory
  }
}
