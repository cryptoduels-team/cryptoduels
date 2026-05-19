/**
 * Redis-backed matchmaking queue — enterprise-grade, multi-instance safe.
 *
 * Data model:
 *   mm:queue:{tierId}:{gameType}  → Sorted Set (score = joinedAt timestamp, member = address)
 *   mm:player:{address}           → Hash { tierId, gameType, joinedAt }   (only while queued)
 *   mm:induel                     → Set of addresses currently in a duel
 *                                     (parity with MatchmakingQueue.matchedPlayers Set —
 *                                      gates ALREADY_IN_DUEL on addPlayer, released only
 *                                      by clearDuel pair cleanup or full clear())
 *   mm:duel:{address}             → Hash { partner, tierId, gameType }   (only while in duel)
 *                                     Partner reference is what makes `clearDuel` preserve
 *                                     the pair invariant: releasing one side releases both.
 *   mm:grace:{address}            → String (JSON) with TTL — grace period after disconnect
 *
 * Matching uses a Lua script (atomic-pair.lua) that atomically:
 *   1. ZPOPMIN x2 from the queue
 *   2. SADD both addresses to mm:induel
 * This prevents two worker instances from matching the same players.
 *
 * Pair cleanup (clearDuel) uses a dedicated Lua script so releasing one
 * side of a matched pair atomically releases the partner too — we must
 * never leave an orphaned half-pair stuck in `mm:induel`, otherwise that
 * partner can never rejoin the queue. This mirrors the in-memory
 * `MatchmakingQueue.clearDuel` fix from PR #172.
 *
 * Implements IMatchmakingQueue — same interface as the in-memory version.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { ErrorCode } from '@cryptoduels/shared/src/types/message.js';
import type { Redis } from 'ioredis';
import type { AddResult, IMatchmakingQueue, MatchResult } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { normalizeAddress } from '@cryptoduels/shared/src/validation/normalize-address.js';
import {
  parseStoredGameType,
  pickRandomInstantGame,
  queueGameSuffix,
} from './instant-game-picker.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load Lua script at module init (once)
const ATOMIC_PAIR_LUA = readFileSync(join(__dirname, 'lua', 'atomic-pair.lua'), 'utf-8');

/**
 * Crash-recovery TTL safety net for orphaned mm:player keys.
 *
 * The in-memory queue-timeout setTimeout is the primary cleanup mechanism
 * (60s default per tier, configurable). If the worker crashes between
 * addPlayer and tryMatch/removePlayer, that setTimeout is lost — the
 * mm:player:{addr} key persists in Redis indefinitely and the player
 * sees ALREADY_IN_QUEUE forever on reconnect.
 *
 * 600s (10 min) is generous: 10x the default queue-timeout, so a normal
 * match cycle never trips the TTL. Only crash-orphaned entries do.
 *
 * NOTE: TTL is set ONLY on mm:player:{addr} (Hash, individual). The
 * mm:queue:{tier}:{game} sorted set has no TTL by design — adding one
 * would risk cascading removal of OTHER active players in the same
 * queue when their TTLs differ. Stale queue entries pointing at expired
 * mm:player keys are tolerable: tryMatch will pop them, attempt to
 * notify players who have no live WebSocket, and the saga compensation
 * (bot-saga C1.5 path) re-queues survivors cleanly.
 */
const PLAYER_KEY_TTL_SECONDS = 600;

/**
 * Lua script for atomic addPlayer — prevents TOCTOU race condition.
 * KEYS[1] = player hash key, KEYS[2] = induel set, KEYS[3] = queue sorted set
 * ARGV[1] = joinedAt, ARGV[2] = tierId, ARGV[3] = gameType, ARGV[4] = address,
 * ARGV[5] = playerKeyTtlSeconds
 * Returns: [1, position] on success, [0, errorCode] on failure.
 */
const ATOMIC_ADD_PLAYER_LUA = `
local playerKey = KEYS[1]
local induelKey = KEYS[2]
local queueKey  = KEYS[3]
local joinedAt  = ARGV[1]
local tierId    = ARGV[2]
local gameType  = ARGV[3]
local address   = ARGV[4]
local ttl       = tonumber(ARGV[5])

-- Check if player already in queue
if redis.call('EXISTS', playerKey) == 1 then
  return {0, 'ALREADY_IN_QUEUE'}
end

-- Check if player in duel
if redis.call('SISMEMBER', induelKey, address) == 1 then
  return {0, 'ALREADY_IN_DUEL'}
end

-- Atomic: ZADD + HSET + EXPIRE (TTL safety net for crash recovery)
redis.call('ZADD', queueKey, joinedAt, address)
redis.call('HSET', playerKey, 'tierId', tierId, 'gameType', gameType, 'joinedAt', joinedAt)
redis.call('EXPIRE', playerKey, ttl)

-- Get position (0-based rank + 1)
local rank = redis.call('ZRANK', queueKey, address)
local position = rank and (rank + 1) or 1
return {1, position}
`;

// Redis key prefixes
const PREFIX = 'mm';
/** Queue key — `undefined` gameType maps to the shared "instant" bucket (engram #1681). */
const QUEUE_KEY = (tierId: number, gameType: GameType | undefined) =>
  `${PREFIX}:queue:${tierId}:${queueGameSuffix(gameType)}`;
const PLAYER_KEY = (address: string) => `${PREFIX}:player:${address}`;
const DUEL_KEY = (address: string) => `${PREFIX}:duel:${address}`;
const DUEL_KEY_PREFIX = `${PREFIX}:duel:`;
const GRACE_KEY = (address: string) => `${PREFIX}:grace:${address}`;
const INDUEL_KEY = `${PREFIX}:induel`;

/**
 * Lua script for atomic pair-aware clearDuel.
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
const ATOMIC_CLEAR_DUEL_LUA = `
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

/** How long a disconnected player holds their queue position (seconds) */
const GRACE_PERIOD_SECONDS = 15;

/** Grace period data stored as JSON string with TTL */
interface GraceData {
  readonly tierId: number;
  /** Stored as number for concrete games, `null` for the instant bucket (engram #1681). */
  readonly gameType: number | null;
  readonly joinedAt: number;
}

/** Parse grace period JSON safely. Returns null on invalid data. */
function parseGraceData(raw: string, address: string): GraceData | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed !== null &&
      typeof parsed === 'object' &&
      typeof (parsed as Record<string, unknown>).tierId === 'number' &&
      typeof (parsed as Record<string, unknown>).joinedAt === 'number'
    ) {
      const gt = (parsed as Record<string, unknown>).gameType;
      if (typeof gt === 'number' || gt === null) {
        return parsed as GraceData;
      }
    }
    logger.error('mm:grace_invalid_shape', { address, raw: raw.slice(0, 200) });
  } catch {
    logger.error('mm:grace_parse_error', { address, raw: raw.slice(0, 200) });
  }
  return null;
}

/**
 * ioredis defineCommand registration — best practice 2026.
 *
 * Each script is registered ONCE per Redis client. ioredis caches the SHA1
 * after first execution and uses EVALSHA on subsequent calls (smaller wire
 * payload, faster server-side dispatch). On NOSCRIPT errors (e.g. after a
 * `SCRIPT FLUSH` admin command or Redis restart that wipes the script
 * cache), ioredis transparently falls back to EVAL and re-loads the script.
 *
 * The previous implementation used `redis.eval()` raw — every call shipped
 * the full Lua source over the wire and gained no caching benefit. The
 * NOSCRIPT recovery path also did not exist.
 */
const ATOMIC_ADD_PLAYER_NUM_KEYS = 3;
const ATOMIC_PAIR_NUM_KEYS = 2;
const ATOMIC_CLEAR_DUEL_NUM_KEYS = 1;

interface RedisWithMatchmakingCommands extends Redis {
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
  atomicPair(queueKey: string, induelKey: string): Promise<string[]>;
  atomicClearDuel(induelKey: string, addr: string, prefix: string): Promise<number>;
}

let commandsRegistered = new WeakSet<Redis>();

function ensureCommandsRegistered(redis: Redis): RedisWithMatchmakingCommands {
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
    commandsRegistered.add(redis);
  }
  return redis as RedisWithMatchmakingCommands;
}

/** Test-only — reset the registration tracker (for `vi.unmock` style cleanup). */
export function _resetDefineCommandTracker(): void {
  commandsRegistered = new WeakSet<Redis>();
}

export class RedisMatchmakingQueue implements IMatchmakingQueue {
  private readonly redis: RedisWithMatchmakingCommands;

  constructor(redis: Redis) {
    this.redis = ensureCommandsRegistered(redis);
  }

  async addPlayer(
    address: `0x${string}`,
    tierId: number,
    gameType: GameType | undefined,
  ): Promise<AddResult> {
    const addr = normalizeAddress(address);
    const queueKey = QUEUE_KEY(tierId, gameType);
    let joinedAt = Date.now();

    // Grace gameType is stored as `null` for instant; normalize both sides for comparison.
    const graceGameTypeForMatch = gameType ?? null;

    // Check for grace period — restore original FIFO position if tier+gameType match
    const graceRaw = await this.redis.get(GRACE_KEY(addr));
    if (graceRaw) {
      await this.redis.del(GRACE_KEY(addr));
      const grace = parseGraceData(graceRaw, addr);

      if (grace && grace.tierId === tierId && grace.gameType === graceGameTypeForMatch) {
        joinedAt = grace.joinedAt;
        logger.info('mm:grace_restored', { address: addr, tierId, gameType, joinedAt });
      } else if (grace) {
        logger.info('mm:grace_ignored_different_queue', {
          address: addr,
          graceTier: grace.tierId,
          graceGame: grace.gameType,
          newTier: tierId,
          newGame: gameType,
        });
      }
    }

    // Atomic check-and-write via Lua — prevents TOCTOU race condition.
    // defineCommand-cached: first call uses EVAL+SCRIPT LOAD, subsequent
    // calls use EVALSHA. NOSCRIPT errors auto-fallback to EVAL.
    //
    // gameType is stored as `queueGameSuffix` ('instant' for undefined, otherwise
    // the numeric string) — `parseStoredGameType` reverses this on read.
    const result = await this.redis.atomicAddPlayer(
      PLAYER_KEY(addr),
      INDUEL_KEY,
      queueKey,
      String(joinedAt),
      String(tierId),
      queueGameSuffix(gameType),
      addr,
      String(PLAYER_KEY_TTL_SECONDS),
    );

    const [ok, value] = result;

    if (ok === 0) {
      const errorCode = value as ErrorCode;
      const errorMessage =
        errorCode === 'ALREADY_IN_QUEUE' ? 'Already in a queue' : 'Currently in a duel';
      return { success: false, errorCode, errorMessage };
    }

    const position = value as number;
    logger.debug('mm:player_added', { address: addr, tierId, gameType, position });

    return { success: true, position };
  }

  async getPlayerQueueInfo(
    address: `0x${string}`,
  ): Promise<{ tierId: number; gameType: GameType | undefined } | null> {
    const info = await this.redis.hgetall(PLAYER_KEY(normalizeAddress(address)));
    if (!info.tierId) return null;
    return {
      tierId: Number(info.tierId),
      gameType: parseStoredGameType(info.gameType),
    };
  }

  async removePlayer(address: `0x${string}`, disconnect?: boolean): Promise<boolean> {
    const addr = normalizeAddress(address);
    const info = await this.redis.hgetall(PLAYER_KEY(addr));
    if (!info.tierId) return false;

    const tierId = Number(info.tierId);
    const gameType = parseStoredGameType(info.gameType);
    const joinedAt = Number(info.joinedAt);
    const queueKey = QUEUE_KEY(tierId, gameType);

    const pipeline = this.redis.pipeline();
    pipeline.zrem(queueKey, addr);
    pipeline.del(PLAYER_KEY(addr));
    // Atomic: grace key SET inside the same pipeline as ZREM+DEL to avoid
    // crash-window where player stays in queue AND has a grace key.
    if (disconnect) {
      // Grace data: encode `undefined` gameType as `null` for JSON storage.
      const graceData: GraceData = { tierId, gameType: gameType ?? null, joinedAt };
      pipeline.set(GRACE_KEY(addr), JSON.stringify(graceData), 'EX', GRACE_PERIOD_SECONDS);
      logger.info('mm:grace_saved', { address: addr, tierId, gameType, ttl: GRACE_PERIOD_SECONDS });
    }
    const results = await pipeline.exec();
    if (results?.some(([err]) => err !== null)) {
      logger.error('mm:remove_player_pipeline_error', {
        address: addr,
        errors: results?.filter(([err]) => err).map(([err]) => String(err)),
      });
      return false;
    }

    logger.debug('mm:player_removed', { address: addr });
    return true;
  }

  async tryMatch(
    tierId: number,
    gameType: GameType | undefined,
  ): Promise<MatchResult | null> {
    const queueKey = QUEUE_KEY(tierId, gameType);

    // Atomic pair extraction via Lua (ZPOPMIN x2 + SADD induel)
    const result = await this.redis.atomicPair(queueKey, INDUEL_KEY);

    if (!result || result.length < 4) return null;

    const [addr1, score1, addr2, score2] = result;
    const now = Date.now();

    // Resolve a concrete GameType for the pair: explicit when caller passed
    // one, or random from the instant pool when undefined (engram #1681).
    const resolvedGameType: GameType = gameType ?? pickRandomInstantGame();

    // Persist per-player duel metadata (partner + tier/gameType) in a
    // pipeline. This is the data `clearDuel` uses to release both sides
    // of the pair. We do NOT move this into `atomic-pair.lua` to keep
    // that script's signature unchanged — the SADD in the Lua is the
    // critical gate for multi-instance race safety; the HSET writes are
    // additive metadata and tolerate a tiny crash window (see note
    // above about testcontainers follow-up).
    const pipeline = this.redis.pipeline();
    pipeline.del(PLAYER_KEY(addr1));
    pipeline.del(PLAYER_KEY(addr2));
    pipeline.hset(DUEL_KEY(addr1), {
      partner: addr2,
      tierId: String(tierId),
      gameType: String(resolvedGameType),
    });
    pipeline.hset(DUEL_KEY(addr2), {
      partner: addr1,
      tierId: String(tierId),
      gameType: String(resolvedGameType),
    });
    await pipeline.exec();

    logger.info('mm:matched', {
      player1: addr1,
      player2: addr2,
      tierId,
      gameType: resolvedGameType,
      instantResolved: gameType === undefined,
      p1WaitMs: now - Number(score1),
      p2WaitMs: now - Number(score2),
    });

    return {
      player1: addr1 as `0x${string}`,
      player2: addr2 as `0x${string}`,
      tierId,
      gameType: resolvedGameType,
    };
  }

  /**
   * Release the player AND their matched partner from the in-duel set
   * (pair invariant). Uses an atomic Lua script so a crash mid-call
   * cannot leave one side stuck forever. No-op on unknown addresses.
   *
   * This mirrors MatchmakingQueue.clearDuel (PR #172 / GAP-D / CONC.2).
   */
  async clearDuel(address: `0x${string}`): Promise<void> {
    const addr = normalizeAddress(address);
    await this.redis.atomicClearDuel(INDUEL_KEY, addr, DUEL_KEY_PREFIX);
  }

  async isInQueue(address: `0x${string}`): Promise<boolean> {
    return (await this.redis.exists(PLAYER_KEY(normalizeAddress(address)))) === 1;
  }

  async isInGracePeriod(address: `0x${string}`): Promise<boolean> {
    return (await this.redis.exists(GRACE_KEY(normalizeAddress(address)))) === 1;
  }

  async isInDuel(address: `0x${string}`): Promise<boolean> {
    return (await this.redis.sismember(INDUEL_KEY, normalizeAddress(address))) === 1;
  }

  async queueDepth(tierId: number, gameType: GameType | undefined): Promise<number> {
    return this.redis.zcard(QUEUE_KEY(tierId, gameType));
  }

  async getTotalWaiting(): Promise<number> {
    // Scan all queue keys and sum their ZCARDs
    let total = 0;
    let cursor = '0';
    do {
      const [nextCursor, keys] = await this.redis.scan(
        cursor,
        'MATCH',
        `${PREFIX}:queue:*`,
        'COUNT',
        100,
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        const pipeline = this.redis.pipeline();
        for (const key of keys) pipeline.zcard(key);
        const results = await pipeline.exec();
        if (results) {
          for (const [err, count] of results) {
            if (!err && typeof count === 'number') total += count;
          }
        }
      }
    } while (cursor !== '0');
    return total;
  }

  async getTotalInDuel(): Promise<number> {
    return this.redis.scard(INDUEL_KEY);
  }

  async clear(): Promise<void> {
    // Delete all matchmaking keys (including grace keys)
    let cursor = '0';
    do {
      const [nextCursor, keys] = await this.redis.scan(
        cursor,
        'MATCH',
        `${PREFIX}:*`,
        'COUNT',
        100,
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        await this.redis.del(...keys);
      }
    } while (cursor !== '0');
  }
}
