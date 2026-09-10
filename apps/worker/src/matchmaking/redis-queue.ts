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
 *
 * Module organisation (engram tech-debt/worker/redis-queue-file-size):
 *   - `redis-queue-keys.ts`     → key naming + TTL constants
 *   - `redis-queue-lua.ts`      → the three Lua scripts + numberOfKeys
 *   - `redis-queue-commands.ts` → `defineCommand` registration + interface
 *   - `redis-queue-grace.ts`    → GraceData shape + safe JSON parser
 *   - this file                  → orchestrator class only
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { ErrorCode } from '@cryptoduels/shared/src/types/message.js';
import { normalizeAddress } from '@cryptoduels/shared/src/validation/normalize-address.js';
import type { Redis } from 'ioredis';
import type { AddResult, IMatchmakingQueue, MatchResult } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import {
  parseStoredGameType,
  pickRandomInstantGame,
  queueGameSuffix,
} from './instant-game-picker.js';
import { expireStaleQueueEntries } from './queue-timeout.js';
import {
  ensureCommandsRegistered,
  type RedisWithMatchmakingCommands,
} from './redis-queue-commands.js';
import { type GraceData, parseGraceData } from './redis-queue-grace.js';
import {
  DUEL_KEY,
  DUEL_KEY_PREFIX,
  GRACE_KEY,
  GRACE_PERIOD_SECONDS,
  IDEMPOTENCY_ENTRY_KEY,
  IDEMPOTENCY_KEY,
  IDEMPOTENCY_TTL_SECONDS,
  INDUEL_KEY,
  PLAYER_KEY,
  PLAYER_KEY_PREFIX,
  PLAYER_KEY_TTL_SECONDS,
  PREFIX,
  QUEUE_KEY,
} from './redis-queue-keys.js';

// Test-only tracker reset re-export (keeps existing spec imports stable).
export { _resetDefineCommandTracker } from './redis-queue-commands.js';

/** Maximum number of players per tier+gameType queue bucket. */
export const MAX_QUEUE_SIZE = 100;

export interface RedisMatchmakingQueueConfig {
  /** Max players per queue bucket. Default: 100 */
  maxQueueSize?: number;
}

export class RedisMatchmakingQueue implements IMatchmakingQueue {
  private readonly redis: RedisWithMatchmakingCommands;
  private readonly maxQueueSize: number;

  constructor(redis: Redis, config?: RedisMatchmakingQueueConfig) {
    this.redis = ensureCommandsRegistered(redis);
    this.maxQueueSize = config?.maxQueueSize ?? MAX_QUEUE_SIZE;
  }

  async addPlayer(
    address: `0x${string}`,
    tierId: number,
    gameType: GameType | undefined,
  ): Promise<AddResult> {
    const addr = normalizeAddress(address);
    const queueKey = QUEUE_KEY(tierId, gameType);
    let joinedAt = Date.now();

    // --- Idempotency gate (PR7) ---
    // Prevents duplicate queue joins from WS retries, network glitches,
    // or double-clicks within the TTL window. The key is scoped to the
    // (gameType, tierUsdc, address) tuple so the same player can join
    // different tiers without collision.
    // Guard: only gate if the player is NOT currently in a queue (playerKey
    // doesn't exist). If they are in a queue, the Lua ALREADY_IN_QUEUE check
    // below handles deduplication. If they are NOT in a queue but the
    // idempotency entry exists, it's stale (left or matched) — clear it and
    // let the Lua checks handle the rejoin.
    const alreadyInQueue = (await this.redis.exists(PLAYER_KEY(addr))) === 1;
    if (!alreadyInQueue) {
      const idempotencyKey = IDEMPOTENCY_KEY(gameType, tierId);
      const idempotencyEntry = IDEMPOTENCY_ENTRY_KEY(addr);
      const idempotencyResult = await this.redis.idempotencyCheck(
        idempotencyKey,
        idempotencyEntry,
        String(IDEMPOTENCY_TTL_SECONDS),
      );
      if (idempotencyResult === 0) {
        // Player was seen before but is NOT currently in a queue.
        // Stale entry (left or matched) — clear the idempotency entry by
        // returning 1 so the Lua check below handles the rejoin.
        logger.debug('mm:idempotency_stale', { address: addr, tierId, gameType });
      }
    }

    // Grace gameType is stored as `null` for instant; normalize both sides for comparison.
    const graceGameTypeForMatch = gameType ?? null;

    // Check for grace period — restore original FIFO position if tier+gameType match.
    // The grace key is deleted ONLY on a successful match so a mismatch rejoin
    // (different tier or gameType) preserves the key for the eventual correct rejoin.
    const graceRaw = await this.redis.get(GRACE_KEY(addr));
    if (graceRaw) {
      const grace = parseGraceData(graceRaw, addr);

      if (grace && grace.tierId === tierId && grace.gameType === graceGameTypeForMatch) {
        await this.redis.del(GRACE_KEY(addr));
        joinedAt = grace.joinedAt;
        logger.info('mm:grace_restored', { address: addr, tierId, gameType, joinedAt });
      } else if (grace) {
        // Grace key is preserved — player may correct their rejoin tier/gameType.
        logger.info('mm:grace_ignored_different_queue', {
          address: addr,
          graceTier: grace.tierId,
          graceGame: grace.gameType,
          newTier: tierId,
          newGame: gameType,
        });
      }
    }

    // Reject if queue is at capacity.
    const depth = await this.redis.zcard(queueKey);
    if (depth >= this.maxQueueSize) {
      logger.warn('mm:queue_full', { queueKey, depth, maxQueueSize: this.maxQueueSize });
      return {
        success: false,
        errorCode: 'QUEUE_FULL',
        errorMessage: 'Queue is full',
      };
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
        // Stryker disable next-line OptionalChaining,MethodExpression: equivalent — reached only when results is non-null (the some-check above gates it); dropping filter/map only reshapes the error-string array inside this log payload
        errors: results?.filter(([err]) => err).map(([err]) => String(err)),
      });
      return false;
    }

    logger.debug('mm:player_removed', { address: addr });
    return true;
  }

  async tryMatch(tierId: number, gameType: GameType | undefined): Promise<MatchResult | null> {
    const queueKey = QUEUE_KEY(tierId, gameType);

    // Expire stale queue entries before attempting to match — prevents
    // players from being stuck in the sorted set after worker restarts.
    // Best-effort: a Redis error here must NOT block the match attempt.
    try {
      await expireStaleQueueEntries(this.redis, gameType, tierId);
    } catch (err) {
      logger.warn('queue:expire_stale_failed', {
        tierId,
        gameType,
        error: err instanceof Error ? err.message : String(err),
      });
    }

    // Resolve a concrete GameType for the pair BEFORE the atomic call so the
    // resolved value is persisted by the Lua into both DUEL_KEY hashes
    // (engram #1681). Caller-supplied gameType wins; undefined picks random
    // from the instant pool.
    const resolvedGameType: GameType = gameType ?? pickRandomInstantGame();

    // Single atomic Lua: ZPOPMIN x2 + SADD induel + DEL PLAYER_KEY x2 +
    // HSET DUEL_KEY x2. Replaces the previous Lua-then-JS-pipeline split
    // (bugfix/atomic-pair-atomicity) — that split could leave PLAYER_KEY
    // surviving a popped sorted set entry if the JS pipeline exec failed
    // partially, producing the production desync where `isInQueue` lied
    // and `tryMatch` returned null forever.
    const result = await this.redis.atomicPair(
      queueKey,
      INDUEL_KEY,
      String(tierId),
      String(resolvedGameType),
      PLAYER_KEY_PREFIX,
      DUEL_KEY_PREFIX,
    );

    if (!result || result.length < 4) return null;

    const [addr1, score1, addr2, score2] = result;
    const now = Date.now();

    // Stryker disable BlockStatement,CallExpression,ConditionalExpression,EqualityOperator,ArithmeticOperator,LogicalOperator: mm:matched payload is telemetry; removal or arithmetic flips there alter no return value
    logger.info('mm:matched', {
      player1: addr1,
      player2: addr2,
      tierId,
      gameType: resolvedGameType,
      instantResolved: gameType === undefined,
      p1WaitMs: now - Number(score1),
      p2WaitMs: now - Number(score2),
    });
    // Stryker restore BlockStatement,CallExpression,ConditionalExpression,EqualityOperator,ArithmeticOperator,LogicalOperator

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

  async getDuelPartner(address: `0x${string}`): Promise<`0x${string}` | null> {
    const addr = normalizeAddress(address);
    const partnerAddr = await this.redis.hget(DUEL_KEY(addr), 'partner');
    // Stryker disable next-line ConditionalExpression: equivalent — when the guard is skipped, partnerAddr is already null/undefined and the fall-through returns that same nullish value; the enter variants stay covered by the partner lookup test
    if (!partnerAddr) return null;
    return partnerAddr as `0x${string}`;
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
      const pipeline = this.redis.pipeline();
      for (const key of keys) pipeline.zcard(key);
      const results = await pipeline.exec();
      if (results) {
        for (const [err, count] of results) {
          if (!err && typeof count === 'number') total += count;
        }
      }
    } while (cursor !== '0');
    return total;
  }

  async getTotalInDuel(): Promise<number> {
    return this.redis.scard(INDUEL_KEY);
  }

  /**
   * Attempt to match two players in the same tier queue.
   *
   * Redis implementation delegates to same-tier matching: adjacent-tier
   * pairing is coordinated at the engine seam (`tryMatchTiered` on
   * `MatchmakingQueue`) and not duplicated per adapter.
   */
  async tryMatchTiered(
    tierId: number,
    gameType: GameType | undefined,
  ): Promise<MatchResult | null> {
    return this.tryMatch(tierId, gameType);
  }

  async clear(): Promise<void> {
    // Delete all matchmaking keys (including grace keys)
    let cursor = '0';
    // Stryker disable ConditionalExpression: equivalent — the mock store answers SCAN in a single page; multi-page cursor is exercised by the wire suite
    do {
      const [nextCursor, keys] = await this.redis.scan(
        cursor,
        'MATCH',
        `${PREFIX}:*`,
        'COUNT',
        100,
      );
      cursor = nextCursor;
      for (const key of keys) await this.redis.del(key);
    } while (cursor !== '0');
    // Stryker restore ConditionalExpression
  }
}
