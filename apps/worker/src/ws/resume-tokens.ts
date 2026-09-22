/**
 * Single-use session-resumption token store over ioredis.
 *
 * Tokens are 32 random bytes, stored as hex (64 chars).
 * SHA-256 hashed at rest — the plaintext token never touches Redis.
 *
 * Lifecycle:
 *  1. issue() generates a token, stores SHA-256(token) → address in Redis
 *     with a 900s TTL, and returns the plaintext token.
 *  2. consume() atomically GETDELs the hashed key, returning the stored
 *     address or null. Single-use by design.
 *
 * When Redis is unavailable, issue() returns null and consume() returns
 * null — the caller must handle these cases without breaking auth flow.
 */

import { createHash, randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';

export interface ResumeTokenStore {
  /** Generate a single-use resume token. Returns null when Redis is unavailable. */
  issue(address: string): Promise<string | null>;
  /**
   * Atomically consume a token (GETDEL). Returns the stored address or null.
   * On Redis errors returns null (fail closed).
   */
  consume(token: string): Promise<`0x${string}` | null>;
}

/** Maximum age of a resume token (900 s = 15 min). */
const TOKEN_TTL_SECONDS = 900;

/** Redis key prefix for resume tokens. */
const KEY_PREFIX = 'ws:resume:';

export function createResumeTokenStore(redis: Redis): ResumeTokenStore {
  return {
    async issue(address: string): Promise<string | null> {
      try {
        const raw = randomBytes(32);
        const hex = raw.toString('hex');
        const hash = createHash('sha256').update(hex).digest('hex');
        const key = `${KEY_PREFIX}${hash}`;
        await redis.set(key, address, 'EX', TOKEN_TTL_SECONDS);
        return hex;
      } catch {
        return null;
      }
    },

    async consume(token: string): Promise<`0x${string}` | null> {
      try {
        const hash = createHash('sha256').update(token).digest('hex');
        const key = `${KEY_PREFIX}${hash}`;
        // GETDEL: atomic single-use — returns the value and deletes the key.
        // ioredis 6.x doesn't expose GETDEL natively — use Lua eval for atomicity.
        const addr = (await redis.eval(
          "local v = redis.call('GET', KEYS[1]); if v then redis.call('DEL', KEYS[1]); end; return v;",
          1,
          key,
        )) as string | null;
        if (!addr || typeof addr !== 'string') return null;
        return addr as `0x${string}`;
      } catch {
        return null;
      }
    },
  };
}
