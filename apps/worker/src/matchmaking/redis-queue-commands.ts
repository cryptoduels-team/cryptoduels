/**
 * ioredis `defineCommand` registration for the matchmaking Lua scripts.
 *
 * Split from `redis-queue.ts` (engram tech-debt/worker/redis-queue-file-size).
 *
 * Each script is registered ONCE per Redis client (tracked by a `WeakSet`).
 * ioredis then caches the SHA1 after the first execution and uses EVALSHA
 * on subsequent calls — smaller wire payload, faster server-side dispatch.
 * On NOSCRIPT errors (e.g. after a `SCRIPT FLUSH` admin command or a Redis
 * restart that wipes the script cache), ioredis transparently falls back to
 * EVAL and re-loads the script.
 *
 * WeakSet was chosen over a Map because we don't want the tracker to keep
 * pruned ioredis clients alive — when a test tears down its Redis instance,
 * the entry vanishes automatically and `_resetDefineCommandTracker` is the
 * explicit escape hatch for `vi.unmock`-style cleanup that needs to start
 * from a known-empty tracker.
 */

import type { Redis } from 'ioredis';
import {
  ATOMIC_ADD_PLAYER_LUA,
  ATOMIC_ADD_PLAYER_NUM_KEYS,
  ATOMIC_CLEAR_DUEL_LUA,
  ATOMIC_CLEAR_DUEL_NUM_KEYS,
  ATOMIC_PAIR_LUA,
  ATOMIC_PAIR_NUM_KEYS,
  IDEMPOTENCY_CHECK_LUA,
  IDEMPOTENCY_CHECK_NUM_KEYS,
} from './redis-queue-lua.js';

/**
 * The ioredis client extended with the three matchmaking custom commands.
 *
 * Surfacing these as typed methods (instead of `redis.call('atomicPair', ...)`)
 * keeps the orchestrator class type-safe at the call sites — a wrong ARGV
 * count or order becomes a TypeScript error rather than a runtime Lua failure.
 */
export interface RedisWithMatchmakingCommands extends Redis {
  atomicAddPlayer(
    playerKey: string,
    induelKey: string,
    queueKey: string,
    joinedAt: string,
    tierId: string,
    gameType: string,
    address: string,
    ttl: string,
  ): Promise<[number, number | string]>;
  atomicPair(
    queueKey: string,
    induelKey: string,
    tierId: string,
    gameType: string,
    playerKeyPrefix: string,
    duelKeyPrefix: string,
  ): Promise<string[]>;
  atomicClearDuel(induelKey: string, addr: string, prefix: string): Promise<number>;
  /** Idempotency check — returns 1 if absent (proceed), 0 if present (skip). */
  idempotencyCheck(
    idempotencyKey: string,
    entryKey: string,
    ttlSeconds: string,
  ): Promise<number>;
}

let commandsRegistered = new WeakSet<Redis>();

/**
 * Idempotent: registers the three custom commands on `redis` if not already
 * registered, and returns the same client narrowed to
 * `RedisWithMatchmakingCommands`. Callers may invoke this every constructor
 * — the tracker guarantees we never call `defineCommand` twice for the same
 * client (which is harmless on ioredis but wastes work).
 */
export function ensureCommandsRegistered(redis: Redis): RedisWithMatchmakingCommands {
  if (!commandsRegistered.has(redis)) {
    redis.defineCommand('atomicAddPlayer', {
      numberOfKeys: ATOMIC_ADD_PLAYER_NUM_KEYS,
      lua: ATOMIC_ADD_PLAYER_LUA,
    });
    redis.defineCommand('atomicPair', {
      numberOfKeys: ATOMIC_PAIR_NUM_KEYS,
      lua: ATOMIC_PAIR_LUA,
    });
    redis.defineCommand('atomicClearDuel', {
      numberOfKeys: ATOMIC_CLEAR_DUEL_NUM_KEYS,
      lua: ATOMIC_CLEAR_DUEL_LUA,
    });
    redis.defineCommand('idempotencyCheck', {
      numberOfKeys: IDEMPOTENCY_CHECK_NUM_KEYS,
      lua: IDEMPOTENCY_CHECK_LUA,
    });
    commandsRegistered.add(redis);
  }
  return redis as RedisWithMatchmakingCommands;
}

/** Test-only — reset the registration tracker (for `vi.unmock` style cleanup). */
export function _resetDefineCommandTracker(): void {
  commandsRegistered = new WeakSet<Redis>();
}
