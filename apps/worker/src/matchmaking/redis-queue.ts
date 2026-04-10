/**
 * Redis-backed matchmaking queue — enterprise-grade, multi-instance safe.
 *
 * Data model:
 *   mm:queue:{tierId}:{gameType}  → Sorted Set (score = joinedAt timestamp, member = address)
 *   mm:player:{address}           → Hash { tierId, gameType, joinedAt }
 *   mm:induel                     → Set of addresses currently in a duel
 *   mm:grace:{address}            → String (JSON) with TTL — grace period after disconnect
 *
 * Matching uses a Lua script (atomic-pair.lua) that atomically:
 *   1. ZPOPMIN x2 from the queue
 *   2. SADD both addresses to mm:induel
 * This prevents two worker instances from matching the same players.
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

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load Lua script at module init (once)
const ATOMIC_PAIR_LUA = readFileSync(join(__dirname, 'lua', 'atomic-pair.lua'), 'utf-8');

/**
 * Lua script for atomic addPlayer — prevents TOCTOU race condition.
 * KEYS[1] = player hash key, KEYS[2] = induel set, KEYS[3] = queue sorted set
 * ARGV[1] = joinedAt, ARGV[2] = tierId, ARGV[3] = gameType, ARGV[4] = address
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

-- Check if player already in queue
if redis.call('EXISTS', playerKey) == 1 then
  return {0, 'ALREADY_IN_QUEUE'}
end

-- Check if player in duel
if redis.call('SISMEMBER', induelKey, address) == 1 then
  return {0, 'ALREADY_IN_DUEL'}
end

-- Atomic: ZADD + HSET
redis.call('ZADD', queueKey, joinedAt, address)
redis.call('HSET', playerKey, 'tierId', tierId, 'gameType', gameType, 'joinedAt', joinedAt)

-- Get position (0-based rank + 1)
local rank = redis.call('ZRANK', queueKey, address)
local position = rank and (rank + 1) or 1
return {1, position}
`;

// Redis key prefixes
const PREFIX = 'mm';
const QUEUE_KEY = (tierId: number, gameType: number) => `${PREFIX}:queue:${tierId}:${gameType}`;
const PLAYER_KEY = (address: string) => `${PREFIX}:player:${address}`;
const GRACE_KEY = (address: string) => `${PREFIX}:grace:${address}`;
const INDUEL_KEY = `${PREFIX}:induel`;

/** How long a disconnected player holds their queue position (seconds) */
const GRACE_PERIOD_SECONDS = 15;

/** Grace period data stored as JSON string with TTL */
interface GraceData {
  readonly tierId: number;
  readonly gameType: number;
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
      typeof (parsed as Record<string, unknown>).gameType === 'number' &&
      typeof (parsed as Record<string, unknown>).joinedAt === 'number'
    ) {
      return parsed as GraceData;
    }
    logger.error('mm:grace_invalid_shape', { address, raw: raw.slice(0, 200) });
  } catch {
    logger.error('mm:grace_parse_error', { address, raw: raw.slice(0, 200) });
  }
  return null;
}

export class RedisMatchmakingQueue implements IMatchmakingQueue {
  constructor(private readonly redis: Redis) {}

  async addPlayer(address: `0x${string}`, tierId: number, gameType: GameType): Promise<AddResult> {
    const queueKey = QUEUE_KEY(tierId, gameType);
    let joinedAt = Date.now();

    // Check for grace period — restore original FIFO position if tier+gameType match
    const graceRaw = await this.redis.get(GRACE_KEY(address));
    if (graceRaw) {
      await this.redis.del(GRACE_KEY(address));
      const grace = parseGraceData(graceRaw, address);

      if (grace && grace.tierId === tierId && grace.gameType === gameType) {
        joinedAt = grace.joinedAt;
        logger.info('mm:grace_restored', { address, tierId, gameType, joinedAt });
      } else if (grace) {
        logger.info('mm:grace_ignored_different_queue', {
          address,
          graceTier: grace.tierId,
          graceGame: grace.gameType,
          newTier: tierId,
          newGame: gameType,
        });
      }
    }

    // Atomic check-and-write via Lua — prevents TOCTOU race condition
    const result = (await this.redis.eval(
      ATOMIC_ADD_PLAYER_LUA,
      3,
      PLAYER_KEY(address),
      INDUEL_KEY,
      queueKey,
      String(joinedAt),
      String(tierId),
      String(gameType),
      address,
    )) as [number, number | string];

    const [ok, value] = result;

    if (ok === 0) {
      const errorCode = value as ErrorCode;
      const errorMessage =
        errorCode === 'ALREADY_IN_QUEUE' ? 'Already in a queue' : 'Currently in a duel';
      return { success: false, errorCode, errorMessage };
    }

    const position = value as number;
    logger.debug('mm:player_added', { address, tierId, gameType, position });

    return { success: true, position };
  }

  async getPlayerQueueInfo(
    address: `0x${string}`,
  ): Promise<{ tierId: number; gameType: GameType } | null> {
    const info = await this.redis.hgetall(PLAYER_KEY(address));
    if (!info.tierId) return null;
    return { tierId: Number(info.tierId), gameType: Number(info.gameType) as GameType };
  }

  async removePlayer(address: `0x${string}`, disconnect?: boolean): Promise<boolean> {
    const info = await this.redis.hgetall(PLAYER_KEY(address));
    if (!info.tierId) return false;

    const tierId = Number(info.tierId);
    const gameType = Number(info.gameType);
    const joinedAt = Number(info.joinedAt);
    const queueKey = QUEUE_KEY(tierId, gameType);

    const pipeline = this.redis.pipeline();
    pipeline.zrem(queueKey, address);
    pipeline.del(PLAYER_KEY(address));
    // Atomic: grace key SET inside the same pipeline as ZREM+DEL to avoid
    // crash-window where player stays in queue AND has a grace key.
    if (disconnect) {
      const graceData: GraceData = { tierId, gameType, joinedAt };
      pipeline.set(GRACE_KEY(address), JSON.stringify(graceData), 'EX', GRACE_PERIOD_SECONDS);
      logger.info('mm:grace_saved', { address, tierId, gameType, ttl: GRACE_PERIOD_SECONDS });
    }
    const results = await pipeline.exec();
    if (results?.some(([err]) => err !== null)) {
      logger.error('mm:remove_player_pipeline_error', {
        address,
        errors: results?.filter(([err]) => err).map(([err]) => String(err)),
      });
      return false;
    }

    logger.debug('mm:player_removed', { address });
    return true;
  }

  async tryMatch(tierId: number, gameType: GameType): Promise<MatchResult | null> {
    const queueKey = QUEUE_KEY(tierId, gameType);

    // Atomic pair extraction via Lua
    const result = (await this.redis.eval(ATOMIC_PAIR_LUA, 2, queueKey, INDUEL_KEY)) as string[];

    if (!result || result.length < 4) return null;

    const [addr1, score1, addr2, score2] = result;
    const now = Date.now();

    // Clean up player info keys
    const pipeline = this.redis.pipeline();
    pipeline.del(PLAYER_KEY(addr1));
    pipeline.del(PLAYER_KEY(addr2));
    await pipeline.exec();

    logger.info('mm:matched', {
      player1: addr1,
      player2: addr2,
      tierId,
      gameType,
      p1WaitMs: now - Number(score1),
      p2WaitMs: now - Number(score2),
    });

    return { player1: addr1 as `0x${string}`, player2: addr2 as `0x${string}`, tierId, gameType };
  }

  async clearDuel(address: `0x${string}`): Promise<void> {
    await this.redis.srem(INDUEL_KEY, address);
  }

  async isInQueue(address: `0x${string}`): Promise<boolean> {
    return (await this.redis.exists(PLAYER_KEY(address))) === 1;
  }

  async isInGracePeriod(address: `0x${string}`): Promise<boolean> {
    return (await this.redis.exists(GRACE_KEY(address))) === 1;
  }

  async isInDuel(address: `0x${string}`): Promise<boolean> {
    return (await this.redis.sismember(INDUEL_KEY, address)) === 1;
  }

  async queueDepth(tierId: number, gameType: GameType): Promise<number> {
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
