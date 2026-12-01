/**
 * Lua scripts for atomic matchmaking operations.
 *
 * Split from `redis-queue.ts` (engram tech-debt/worker/redis-queue-file-size).
 *
 * Why a dedicated module: Lua scripts ARE the contract between the worker
 * and Redis for everything that must be atomic across multiple keys. Two
 * worker instances must never both succeed in matching the same pair of
 * players — that invariant lives in `atomic-pair.lua` (loaded from disk for
 * easier review/diff) and in the inline scripts here. Keeping them in one
 * module makes it impossible to add a new Redis multi-key operation without
 * reviewing them alongside the existing ones.
 *
 * EVAL vs EVALSHA: ioredis `defineCommand` caches the SHA1 after the first
 * call and uses EVALSHA on subsequent invocations (smaller wire payload,
 * faster server-side dispatch). On NOSCRIPT errors (after a `SCRIPT FLUSH`
 * admin command or a Redis restart that wipes the script cache), ioredis
 * transparently falls back to EVAL and re-loads. The previous implementation
 * used `redis.eval()` raw — every call shipped the full Lua source.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Atomic pair match — window-bounded selection + SADD induel + DEL PLAYER_KEY
 * x2 + HSET DUEL_KEY x2. Replaces a previous Lua-then-JS-pipeline split that
 * could leave PLAYER_KEY surviving a popped sorted set entry on partial
 * pipeline failure (engram bugfix/atomic-pair-atomicity).
 *
 * The window selection (lichess-pool-study §5) lives inside the script: the
 * anchor's wait widens a rating window by min(WIDEN_CAP, waitSec × WIDEN_RATE)
 * and the mate is the oldest candidate inside it — WIDEN_CAP=0 is the kill
 * switch that restores pure FIFO. All in the same single execution, so the
 * selection is as atomic as the pop.
 *
 * Loaded from disk so it can be diffed/reviewed independently and shared
 * with operational tooling that wants to inspect the exact bytes ioredis
 * registers via SCRIPT LOAD.
 */
export const ATOMIC_PAIR_LUA = readFileSync(join(__dirname, 'lua', 'atomic-pair.lua'), 'utf-8');

/**
 * Atomic addPlayer — prevents the TOCTOU race between EXISTS/SISMEMBER and
 * the ZADD+HSET writes. Without this script a second concurrent addPlayer
 * could pass the existence check before the first one's writes landed.
 *
 * KEYS[1] = player hash key, KEYS[2] = induel set, KEYS[3] = queue sorted set
 * ARGV[1] = joinedAt, ARGV[2] = tierId, ARGV[3] = gameType, ARGV[4] = address,
 * ARGV[5] = playerKeyTtlSeconds, ARGV[6] = rating (string integer; '' = no
 * rating field written — the pairing window falls back to 1500)
 * Returns: [1, position] on success, [0, errorCode] on failure.
 *
 * The rating is the dynamic-window input (lichess-pool-study §5.2): it is
 * read back from this hash by atomic-pair.lua and is deliberately NOT the
 * queue score, which stays the FIFO-ordered joinedAt.
 */
export const ATOMIC_ADD_PLAYER_LUA = `
local playerKey = KEYS[1]
local induelKey = KEYS[2]
local queueKey  = KEYS[3]
local joinedAt  = ARGV[1]
local tierId    = ARGV[2]
local gameType  = ARGV[3]
local address   = ARGV[4]
local ttl       = tonumber(ARGV[5])
local rating    = ARGV[6] or ''

-- Check if player already in this specific queue (ZSCORE is more precise
-- than EXISTS playerKey which would block cross-tier rejoin).
if redis.call('ZSCORE', queueKey, address) ~= false then
  return {0, 'ALREADY_IN_QUEUE'}
end

-- Check if player in duel
if redis.call('SISMEMBER', induelKey, address) == 1 then
  return {0, 'ALREADY_IN_DUEL'}
end

-- Atomic: ZADD + HSET + EXPIRE (TTL safety net for crash recovery)
redis.call('ZADD', queueKey, joinedAt, address)
if rating ~= '' then
  redis.call('HSET', playerKey, 'tierId', tierId, 'gameType', gameType, 'joinedAt', joinedAt, 'rating', rating)
else
  redis.call('HSET', playerKey, 'tierId', tierId, 'gameType', gameType, 'joinedAt', joinedAt)
end
-- Add jitter to prevent thundering herd on simultaneous expiry
local jitteredTtl = ttl + math.random(0, 3)
redis.call('EXPIRE', playerKey, jitteredTtl)

-- Get position (0-based rank + 1)
local rank = redis.call('ZRANK', queueKey, address)
local position = rank and (rank + 1) or 1
return {1, position}
`;

/**
 * Atomic pair-aware clearDuel.
 *
 * KEYS[1] = induel set key
 * ARGV[1] = address to clear
 * ARGV[2] = duel hash key prefix (e.g., "mm:duel:")
 *
 * Releases both sides of the matched pair in a single round-trip:
 *   1. HGET partner from mm:duel:{addr}
 *   2. DEL mm:duel:{addr}, SREM induel addr
 *   3. If partner found, DEL mm:duel:{partner}, SREM induel partner
 *
 * No-op (returns 0) when the address has no duel record — safe to call
 * from racing callsites (processor + duel-reaper + bot-recovery can all
 * fire clearDuel for the same address without races).
 *
 * Returns: number of addresses released (0, 1, or 2).
 */
export const ATOMIC_CLEAR_DUEL_LUA = `
local induelKey = KEYS[1]
local addr      = ARGV[1]
local prefix    = ARGV[2]
local duelKey   = prefix .. addr

local partner = redis.call('HGET', duelKey, 'partner')

redis.call('DEL', duelKey)
local removed = redis.call('SREM', induelKey, addr)

if partner and partner ~= '' then
  local partnerKey = prefix .. partner
  redis.call('DEL', partnerKey)
  removed = removed + redis.call('SREM', induelKey, partner)
end

return removed
`;

/** numberOfKeys for ioredis `defineCommand` registration. */
export const ATOMIC_ADD_PLAYER_NUM_KEYS = 3;
export const ATOMIC_PAIR_NUM_KEYS = 2;
export const ATOMIC_CLEAR_DUEL_NUM_KEYS = 1;
export const ATOMIC_REMOVE_PLAYER_NUM_KEYS = 3;

/**
 * Atomic removePlayer — ZREM queue + DEL player hash + DEL grace key.
 *
 * Replaces the non-atomic pipeline (ZREM → DEL player → SET grace)
 * that could leave stale PLAYER_KEY or orphaned queue entries on partial
 * failure. When a worker crashes mid-pipeline, the sorted set entry
 * disappears but the PLAYER_KEY survives — isInQueue keeps returning true
 * and the player is locked out of rejoining.
 *
 * KEYS[1] = queue sorted set key
 * KEYS[2] = player hash key
 * KEYS[3] = grace key
 * ARGV[1] = address
 * ARGV[2] = "1" if disconnect (delete grace), "0" if voluntary
 *
 * Returns: number of keys deleted (0, 1, or 2).
 */
export const ATOMIC_REMOVE_PLAYER_LUA = readFileSync(
  join(__dirname, 'lua', 'atomic-remove.lua'),
  'utf-8',
);
