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
 * Matching uses atomic-pair.lua: window-bounded selection (anchor ZPOPMIN 1,
 * window widens with the anchor's wait, bounded candidate batch filtered by
 * rating distance; WIDEN_CAP=0 = kill switch = pure-FIFO ZPOPMIN-2), SADD to
 * mm:induel, duel hashes, pending proposal — one script execution, so two
 * worker instances can never match the same players.
 *
 * Pair cleanup (clearDuel) uses a dedicated Lua script so releasing one
 * side of a matched pair atomically releases the partner too — we must
 * never leave an orphaned half-pair stuck in `mm:induel`, otherwise that
 * partner can never rejoin the queue. This mirrors the in-memory
 * `MatchmakingQueue.clearDuel` fix from PR #172.
 *
 * Implements IMatchmakingQueue — same interface as the in-memory version.
 *
 * Module splits (tech-debt/worker/redis-queue-file-size): redis-queue-keys.ts (keys/TTL), redis-queue-lua.ts
 * (Lua scripts), redis-queue-commands.ts (defineCommand), redis-queue-grace.ts (GraceData); this file = orchestrator.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { ErrorCode } from '@cryptoduels/shared/types/message';
import { normalizeAddress } from '@cryptoduels/shared/validation/normalize-address';
import type { Redis } from 'ioredis';
import {
  MM_CANDIDATE_BATCH_DEFAULT,
  readMatchmakingWindowEnv,
} from '../config/matchmaking-window.js';
import type { AddResult, IMatchmakingQueue, MatchResult } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import {
  parseStoredGameType,
  pickRandomInstantGame,
  queueGameSuffix,
} from './instant-game-picker.js';
import { expireStaleBestEffort, logMatchedTelemetry } from './match-telemetry.js';
import { PENDING_KEY_PREFIX, PENDING_MATCH_TTL_MS } from './pending-match.js';
import { PENDING_SWEEP_KEY } from './pending-sweep.js';
import { clearAllMatchmakingKeys } from './redis-queue-clear.js';
import {
  ensureCommandsRegistered,
  type RedisWithMatchmakingCommands,
} from './redis-queue-commands.js';
import { parseGraceData } from './redis-queue-grace.js';
import {
  DUEL_KEY,
  DUEL_KEY_PREFIX,
  GRACE_KEY,
  GRACE_PERIOD_SECONDS,
  INDUEL_KEY,
  PLAYER_KEY,
  PLAYER_KEY_PREFIX,
  PLAYER_KEY_TTL_SECONDS,
  PREFIX,
  QUEUE_KEY,
  TIMEOUT_COUNTER_KEY_PREFIX,
} from './redis-queue-keys.js';
import type { SweepNotifier } from './sweep-notifier.js';
import { SweepNotifierHolder } from './sweep-notifier.js';

/** Maximum number of players per tier+gameType queue bucket. */
export const MAX_QUEUE_SIZE = 100;

export interface RedisMatchmakingQueueConfig {
  /** Max players per queue bucket. Default: 100 */
  maxQueueSize?: number;
  /** Rating points the pairing window widens per second of anchor wait. Default: env MM_WIDEN_RATE (2). */
  widenRate?: number;
  /** Max widening in rating points. Default: env MM_WIDEN_CAP (300). `0` = kill switch (pure FIFO). */
  widenCap?: number;
  /** Max candidates scanned per pairing attempt. Default: 32. */
  candidateBatchK?: number;
  /** Optional rating source (lichess-pool-study §5.2): writes the player hash `rating` field on join. Absent in v1 (no ELO engine yet) — the window then falls back to 1500 for everyone. Best-effort: a failing source must never block the join. */
  ratingSource?: (address: string) => Promise<number | undefined>;
  /** Liveness cap per swept entry (R2 M2 fix): the sweep notifier; see sweep-notifier.ts. */
  notifyPlayer?: SweepNotifier;
  /** Constitution #8 sweep offer gate (tier-1 sweep wins the 60s max-wait). See bot-offer.ts. */
  botOffer?: (address: string, tier: number, gameType: GameType | undefined) => void;
}
export class RedisMatchmakingQueue implements IMatchmakingQueue {
  private readonly redis: RedisWithMatchmakingCommands;
  private readonly maxQueueSize: number;
  private readonly widenRate: number;
  private readonly widenCap: number;
  private readonly candidateBatchK: number;
  private readonly ratingSource: ((address: string) => Promise<number | undefined>) | null;
  private readonly sweepNotifier: SweepNotifierHolder;
  private botOffer:
    | ((address: string, tier: number, gameType: GameType | undefined) => void)
    | undefined;

  constructor(redis: Redis, config?: RedisMatchmakingQueueConfig) {
    this.redis = ensureCommandsRegistered(redis);
    this.maxQueueSize = config?.maxQueueSize ?? MAX_QUEUE_SIZE;
    const windowEnv = readMatchmakingWindowEnv();
    this.widenRate = config?.widenRate ?? windowEnv.widenRate;
    this.widenCap = config?.widenCap ?? windowEnv.widenCap;
    this.candidateBatchK = config?.candidateBatchK ?? MM_CANDIDATE_BATCH_DEFAULT;
    this.ratingSource = config?.ratingSource ?? null;
    this.sweepNotifier = new SweepNotifierHolder(config?.notifyPlayer);
    this.botOffer = config?.botOffer;
  }

  /** Late wiring seam: sessions are created after the runtime (bootstrap.ts). */
  setSweepNotifier(notifyPlayer: SweepNotifier): void {
    this.sweepNotifier.setSweepNotifier(notifyPlayer);
  }

  /** Late wiring seam: the bot offer resolves after config validation. */
  setBotOffer(offer: NonNullable<RedisMatchmakingQueueConfig['botOffer']>): void {
    this.botOffer = offer;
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
    //
    // Rating (lichess-pool-study §5.2): the window's input lives in this hash,
    // never in the queue score. Best-effort — a failing rating source must not
    // block the join (the window then falls back to 1500 in the Lua).
    let rating = '';
    if (this.ratingSource) {
      try {
        const r = await this.ratingSource(addr);
        if (r !== undefined) rating = String(r);
      } catch (err) {
        logger.warn('mm:rating_source_failed', {
          address: addr,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const result = await this.redis.atomicAddPlayer(
      PLAYER_KEY(addr),
      INDUEL_KEY,
      queueKey,
      String(joinedAt),
      String(tierId),
      queueGameSuffix(gameType),
      addr,
      String(PLAYER_KEY_TTL_SECONDS),
      rating,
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

    // Atomic: ZREM queue + DEL player hash + (SET or DEL grace key) in a
    // single Lua script. No JS pipeline runs between these operations,
    // eliminating the desync where PLAYER_KEY survived a queue removal
    // (isInQueue=true silently, tryMatch returns null forever).
    const removed = await this.redis.atomicRemovePlayer(
      queueKey,
      PLAYER_KEY(addr),
      GRACE_KEY(addr),
      addr,
      disconnect ? '1' : '0',
      String(tierId),
      queueGameSuffix(gameType),
      String(joinedAt),
      String(GRACE_PERIOD_SECONDS),
    );

    logger.debug('mm:player_removed', { address: addr, removed });
    return removed > 0;
  }

  async tryMatch(tierId: number, gameType: GameType | undefined): Promise<MatchResult | null> {
    const queueKey = QUEUE_KEY(tierId, gameType);

    await expireStaleBestEffort(
      this.redis,
      tierId,
      gameType,
      this.sweepNotifier.get(),
      this.botOffer,
    );

    // Resolve a concrete GameType for the pair BEFORE the atomic call so the
    // resolved value is persisted by the Lua into both DUEL_KEY hashes
    // (engram #1681). Caller-supplied gameType wins; undefined picks random
    // from the instant pool.
    const resolvedGameType: GameType = gameType ?? pickRandomInstantGame();

    // Single atomic Lua: window-bounded selection + SADD induel + DEL
    // PLAYER_KEY x2 + HSET DUEL_KEY x2 + commit proposal (all in one script
    // execution — bugfix/atomic-pair-atomicity). The window widens with the
    // anchor's wait (lichess-pool-study §5); widenCap 0 = kill switch =
    // today's pure FIFO.
    const result = await this.redis.atomicPair(
      queueKey,
      INDUEL_KEY,
      String(tierId),
      String(resolvedGameType),
      PLAYER_KEY_PREFIX,
      DUEL_KEY_PREFIX,
      PENDING_KEY_PREFIX,
      String(PENDING_MATCH_TTL_MS),
      PENDING_SWEEP_KEY,
      String(Date.now()),
      String(this.widenRate),
      String(this.widenCap),
      String(this.candidateBatchK),
      TIMEOUT_COUNTER_KEY_PREFIX,
    );

    if (!result || result.length < 4) return null;

    const [addr1, score1, addr2, score2, widenPts, anchorRating, mateRating] = result;
    logMatchedTelemetry({
      addr1,
      addr2,
      score1,
      score2,
      tierId,
      gameType: resolvedGameType,
      instantResolved: gameType === undefined,
      widenPts,
      anchorRating,
      mateRating,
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

  async clear(): Promise<void> {
    // Delete all matchmaking keys (including grace keys). Implementation in
    // redis-queue-clear.ts (400-line-cap split, F3-G7).
    await clearAllMatchmakingKeys(this.redis);
  }
}
