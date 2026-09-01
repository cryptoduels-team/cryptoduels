/**
 * In-memory matchmaking queue.
 *
 * Per-tier queue for instant games. When two players are in the same
 * tier queue, they are matched and a duel is created on-chain.
 *
 * Players can only be in one queue at a time (enforced by playerQueues map).
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { normalizeAddress } from '@cryptoduels/shared/src/validation/normalize-address.js';
import type {
  AddResult,
  DuelEntry,
  IMatchmakingQueue,
  MatchResult,
  PlayerEntry,
} from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { type CrossTierMatchContext, tryMatchTiered } from './cross-tier-match.js';
import { pickRandomInstantGame, queueGameSuffix } from './instant-game-picker.js';

/** How long a disconnected player holds their queue position (ms) */
const GRACE_PERIOD_MS = 15_000;

/** Entry stored during grace period after disconnect */
interface GracePeriodEntry {
  readonly entry: PlayerEntry;
  readonly originalIndex: number;
  readonly queueKey: string;
  readonly timer: ReturnType<typeof setTimeout>;
}

// Re-export types for backward compatibility with existing imports
export type { AddResult, DuelEntry, MatchResult, PlayerEntry };

/**
 * Queue key combining tier and game type. `undefined` gameType maps to the
 * shared "instant" bucket — both players omitting gameType land in the same
 * queue and receive a random game at pair time (engram #1681).
 */
function queueKey(tierId: number, gameType: GameType | undefined): string {
  return `${tierId}:${queueGameSuffix(gameType)}`;
}

/**
 * In-memory matchmaking queue — implements IMatchmakingQueue.
 * Used when REDIS_URL is not configured (local dev, single-instance).
 */
export class MatchmakingQueue implements IMatchmakingQueue {
  /** Queue entries by tier:gameType */
  private readonly queues = new Map<string, PlayerEntry[]>();
  /** Which queue each player is in (for fast lookup) */
  private readonly playerQueues = new Map<string, string>();
  /** Players currently in a duel — stores tier/game + partner for pair invariant */
  private readonly inDuel = new Map<string, DuelEntry>();
  /** In-flight match protection — released by clearDuel() per player, or by clear() as a full reset (GAP-D / CONC.1) */
  private readonly matchedPlayers = new Set<string>();
  /** Disconnected players holding their position during grace period */
  private readonly gracePeriod = new Map<string, GracePeriodEntry>();

  /**
   * Add a player to the matchmaking queue.
   * Returns success with queue position, or error code on failure.
   */
  async addPlayer(
    address: `0x${string}`,
    tierId: number,
    gameType: GameType | undefined,
  ): Promise<AddResult> {
    const addr = normalizeAddress(address);
    // Check if player is reconnecting during grace period
    const grace = this.gracePeriod.get(addr);
    if (grace) {
      clearTimeout(grace.timer);
      this.gracePeriod.delete(addr);

      const key = queueKey(tierId, gameType);

      // Same tier+gameType -> restore to original FIFO position
      if (grace.queueKey === key) {
        let queue = this.queues.get(key);
        if (!queue) {
          queue = [];
          this.queues.set(key, queue);
        }

        // GAP-9: Clock skew detection
        const now = Date.now();
        const clockSkewed = queue.length > 0 && now < queue[0].joinedAt;

        let insertAt: number;
        if (clockSkewed) {
          insertAt = queue.length;
          // Stryker disable next-line CallExpression: log line; removal alters no behavior
          logger.warn('queue:grace_clock_skew', {
            address: addr,
            now,
            graceJoinedAt: grace.entry.joinedAt,
            headJoinedAt: queue[0].joinedAt,
          });
        } else {
          insertAt = Math.min(grace.originalIndex, queue.length);
        }

        queue.splice(insertAt, 0, grace.entry);
        this.playerQueues.set(addr, key);

        const position = insertAt + 1;
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.info('queue:reconnected', {
          address: addr,
          tierId,
          gameType,
          position,
          queueSize: queue.length,
        });

        return { success: true, position };
      }

      // Different tier+gameType -> fresh entry (fall through to normal add)
    }

    // Check if player is already in a queue
    if (this.playerQueues.has(addr)) {
      return {
        success: false,
        errorCode: 'ALREADY_IN_QUEUE',
        errorMessage: 'Already in matchmaking queue',
      };
    }

    // Check if player is in an active duel (includes in-flight matches that survive clear)
    if (this.inDuel.has(addr) || this.matchedPlayers.has(addr)) {
      return {
        success: false,
        errorCode: 'ALREADY_IN_DUEL',
        errorMessage: 'Already in an active duel',
      };
    }

    const key = queueKey(tierId, gameType);
    let queue = this.queues.get(key);
    if (!queue) {
      queue = [];
      this.queues.set(key, queue);
    }

    const entry: PlayerEntry = {
      address: addr,
      tierId,
      gameType,
      joinedAt: Date.now(),
    };

    queue.push(entry);
    this.playerQueues.set(addr, key);

    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.info('queue:joined', {
      address: addr,
      tierId,
      gameType,
      position: queue.length,
      queueSize: queue.length,
    });

    return { success: true, position: queue.length };
  }

  /** Get the queue info (tierId + gameType) for a player, or null if not in queue. */
  async getPlayerQueueInfo(
    address: `0x${string}`,
  ): Promise<{ tierId: number; gameType: GameType | undefined } | null> {
    const addr = normalizeAddress(address);
    const key = this.playerQueues.get(addr);
    // Stryker disable next-line ConditionalExpression: equivalent: undefined key falls through to the !entry guard below, same null result
    if (!key) return null;
    const queue = this.queues.get(key);
    const entry = queue?.find((e) => e.address === addr);
    if (!entry) return null;
    return { tierId: entry.tierId, gameType: entry.gameType };
  }

  /**
   * Remove a player from whatever queue they're in.
   * Returns true if the player was found and removed.
   *
   * When `disconnect` is true (default), the player enters a grace period
   * where they can reconnect and restore their original FIFO position.
   * When false (voluntary leave), the player is fully removed immediately.
   */
  async removePlayer(address: `0x${string}`, disconnect = false): Promise<boolean> {
    const addr = normalizeAddress(address);

    // Timeout cancellation on disconnect is handled by the WS layer
    // (server close handler) before calling removePlayer, to keep this
    // data module free of queue-timeout coupling.

    // If player is in grace period already, cancel it
    const existingGrace = this.gracePeriod.get(addr);
    if (existingGrace) {
      clearTimeout(existingGrace.timer);
      this.gracePeriod.delete(addr);
    }

    const key = this.playerQueues.get(addr);
    if (!key && !existingGrace) return false;

    const queue = key ? this.queues.get(key) : undefined;
    let entry: PlayerEntry | undefined;
    // Stryker disable next-line UnaryOperator: equivalent: sentinel is overwritten when the entry is found and never read otherwise (grace requires a found entry)
    let originalIndex = -1;

    if (queue) {
      originalIndex = queue.findIndex((e) => e.address === addr);
      if (originalIndex !== -1) {
        entry = queue[originalIndex];
        queue.splice(originalIndex, 1);
      }
      // Clean up empty queues
      if (queue.length === 0 && key) {
        this.queues.delete(key);
      }
    }

    this.playerQueues.delete(addr);

    // Start grace period for disconnects
    if (disconnect && entry && key) {
      const timer = setTimeout(() => {
        this.gracePeriod.delete(addr);
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.info('queue:grace-expired', { address: addr });
      }, GRACE_PERIOD_MS);

      this.gracePeriod.set(addr, {
        entry,
        originalIndex,
        queueKey: key,
        timer,
      });
    }

    // Stryker disable next-line CallExpression,ConditionalExpression,LogicalOperator,BooleanLiteral: log line and telemetry payload; removal alters no behavior
    logger.info('queue:left', { address: addr, gracePeriod: disconnect && !!entry });
    return true;
  }

  /**
   * Try to match two players in the same tier+gameType queue.
   * Returns null if fewer than 2 players are waiting.
   * FIFO: first two players are matched.
   */
  async tryMatch(tierId: number, gameType: GameType | undefined): Promise<MatchResult | null> {
    const key = queueKey(tierId, gameType);
    const queue = this.queues.get(key);
    if (!queue || queue.length < 2) return null;

    const p1 = queue.shift() as PlayerEntry;
    const p2 = queue.shift() as PlayerEntry;

    // Clean up player tracking
    this.playerQueues.delete(p1.address);
    this.playerQueues.delete(p2.address);

    // Resolve a concrete GameType for the pair:
    //   - explicit gameType → use as-is
    //   - undefined (instant bucket) → pick once for BOTH players
    //     (engram #1681: per-player picking was the root cause of ~67% no-match)
    const resolvedGameType: GameType = gameType ?? pickRandomInstantGame();

    // Mark both as in duel with partner reference for pair invariant
    this.matchedPlayers.add(p1.address);
    this.matchedPlayers.add(p2.address);
    this.inDuel.set(p1.address, {
      tierId,
      gameType: resolvedGameType,
      partner: p2.address,
    });
    this.inDuel.set(p2.address, {
      tierId,
      gameType: resolvedGameType,
      partner: p1.address,
    });

    if (queue.length === 0) {
      this.queues.delete(key);
    }

    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.info('queue:matched', {
      player1: p1.address,
      player2: p2.address,
      tierId,
      gameType: resolvedGameType,
      // Stryker disable next-line ConditionalExpression,EqualityOperator: log payload: telemetry flag only, no behavior reads it
      instantResolved: gameType === undefined,
      // Stryker disable next-line ArithmeticOperator: log payload: wait-time telemetry, no behavior reads it
      p1WaitMs: Date.now() - p1.joinedAt,
      // Stryker disable next-line ArithmeticOperator: log payload: wait-time telemetry, no behavior reads it
      p2WaitMs: Date.now() - p2.joinedAt,
    });

    return {
      player1: p1.address,
      player2: p2.address,
      tierId,
      gameType: resolvedGameType,
      crossTier: false,
    };
  }

  /**
   * Mark a player as no longer in a duel (after resolution or cancellation).
   * Also clears partner to preserve pair invariant (GAP-D / CONC.2).
   */
  async clearDuel(address: `0x${string}`): Promise<void> {
    const addr = normalizeAddress(address);
    const info = this.inDuel.get(addr);
    this.inDuel.delete(addr);
    this.matchedPlayers.delete(addr);
    // Clear partner to prevent orphaned inDuel entries (GAP-D / CONC.2)
    if (info?.partner) {
      this.inDuel.delete(info.partner);
      this.matchedPlayers.delete(info.partner);
    }
  }

  /** Check if a player is in the queue (includes grace period) */
  async isInQueue(address: `0x${string}`): Promise<boolean> {
    const addr = normalizeAddress(address);
    return this.playerQueues.has(addr) || this.gracePeriod.has(addr);
  }

  /** Check if a player is in a grace period after disconnect */
  async isInGracePeriod(address: `0x${string}`): Promise<boolean> {
    return this.gracePeriod.has(normalizeAddress(address));
  }

  /** Check if a player is in a duel */
  async isInDuel(address: `0x${string}`): Promise<boolean> {
    return this.inDuel.has(normalizeAddress(address));
  }

  /** Get the partner address for a player in an active duel, or null if not in a duel. */
  async getDuelPartner(address: `0x${string}`): Promise<`0x${string}` | null> {
    const addr = normalizeAddress(address);
    const entry = this.inDuel.get(addr);
    return entry?.partner ?? null;
  }

  /** Get queue depth for a specific tier+gameType (undefined = instant bucket) */
  async queueDepth(tierId: number, gameType: GameType | undefined): Promise<number> {
    return this.queues.get(queueKey(tierId, gameType))?.length ?? 0;
  }

  /** Total number of players across all queues */
  async getTotalWaiting(): Promise<number> {
    return this.playerQueues.size;
  }

  /** Total number of players in active duels */
  async getTotalInDuel(): Promise<number> {
    return this.inDuel.size;
  }

  /**
   * Tries to match two players, falling back to adjacent tiers when no
   * same-tier pair exists. Delegates to the shared tiered seam.
   */
  async tryMatchTiered(
    tierId: number,
    gameType: GameType | undefined,
  ): Promise<MatchResult | null> {
    const ctx: CrossTierMatchContext = {
      queues: this.queues,
      playerQueues: this.playerQueues,
      matchedPlayers: this.matchedPlayers,
      inDuel: this.inDuel,
    };
    return tryMatchTiered(ctx, tierId, gameType, {
      sameTierMatch: (t, g) => this.tryMatch(t, g),
      queueKey,
      pickGame: pickRandomInstantGame,
      // Stryker disable next-line ArrowFunction: log adapter: stubbing it to no-op drops cross-tier telemetry only
      log: (event, data) => logger.info(event, data),
    });
  }

  /** Clear all queues (used during shutdown). */
  async clear(): Promise<void> {
    for (const { timer } of this.gracePeriod.values()) {
      clearTimeout(timer);
    }
    this.gracePeriod.clear();
    this.queues.clear();
    this.playerQueues.clear();
    this.inDuel.clear();
    this.matchedPlayers.clear();
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.info('queue:cleared');
  }
}
