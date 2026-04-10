/**
 * In-memory matchmaking queue.
 *
 * Per-tier queue for instant games. When two players are in the same
 * tier queue, they are matched and a duel is created on-chain.
 *
 * Players can only be in one queue at a time (enforced by playerQueues map).
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type {
  AddResult,
  IMatchmakingQueue,
  MatchResult,
  PlayerEntry,
} from '../infra/interfaces.js';
import { logger } from '../logger.js';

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
export type { AddResult, MatchResult, PlayerEntry };

/** Queue key combining tier and game type */
function queueKey(tierId: number, gameType: GameType): string {
  return `${tierId}:${gameType}`;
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
  /** Players currently in a duel (cannot join queue) */
  private readonly inDuel = new Set<string>();
  /** Disconnected players holding their position during grace period */
  private readonly gracePeriod = new Map<string, GracePeriodEntry>();

  /**
   * Add a player to the matchmaking queue.
   * Returns success with queue position, or error code on failure.
   */
  async addPlayer(address: `0x${string}`, tierId: number, gameType: GameType): Promise<AddResult> {
    // Check if player is reconnecting during grace period
    const grace = this.gracePeriod.get(address);
    if (grace) {
      clearTimeout(grace.timer);
      this.gracePeriod.delete(address);

      const key = queueKey(tierId, gameType);

      // Same tier+gameType → restore to original FIFO position
      if (grace.queueKey === key) {
        let queue = this.queues.get(key);
        if (!queue) {
          queue = [];
          this.queues.set(key, queue);
        }

        // Insert at original index (clamped to current queue length)
        const insertAt = Math.min(grace.originalIndex, queue.length);
        queue.splice(insertAt, 0, grace.entry);
        this.playerQueues.set(address, key);

        const position = insertAt + 1;
        logger.info('queue:reconnected', {
          address,
          tierId,
          gameType,
          position,
          queueSize: queue.length,
        });

        return { success: true, position };
      }

      // Different tier+gameType → fresh entry (fall through to normal add)
    }

    // Check if player is already in a queue
    if (this.playerQueues.has(address)) {
      return {
        success: false,
        errorCode: 'ALREADY_IN_QUEUE',
        errorMessage: 'Already in matchmaking queue',
      };
    }

    // Check if player is in an active duel
    if (this.inDuel.has(address)) {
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
      address,
      tierId,
      gameType,
      joinedAt: Date.now(),
    };

    queue.push(entry);
    this.playerQueues.set(address, key);

    logger.info('queue:joined', {
      address,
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
  ): Promise<{ tierId: number; gameType: GameType } | null> {
    const key = this.playerQueues.get(address);
    if (!key) return null;
    const queue = this.queues.get(key);
    const entry = queue?.find((e) => e.address === address);
    if (!entry) return null;
    return { tierId: entry.tierId, gameType: entry.gameType };
  }

  /**
   * Remove a player from whatever queue they're in.
   * Returns true if the player was found and removed.
   */
  /**
   * Remove a player from whatever queue they're in.
   * Returns true if the player was found and removed.
   *
   * When `disconnect` is true (default), the player enters a grace period
   * where they can reconnect and restore their original FIFO position.
   * When false (voluntary leave), the player is fully removed immediately.
   */
  async removePlayer(address: `0x${string}`, disconnect = false): Promise<boolean> {
    // If player is in grace period already, cancel it
    const existingGrace = this.gracePeriod.get(address);
    if (existingGrace) {
      clearTimeout(existingGrace.timer);
      this.gracePeriod.delete(address);
    }

    const key = this.playerQueues.get(address);
    if (!key && !existingGrace) return false;

    const queue = key ? this.queues.get(key) : undefined;
    let entry: PlayerEntry | undefined;
    let originalIndex = -1;

    if (queue) {
      originalIndex = queue.findIndex((e) => e.address === address);
      if (originalIndex !== -1) {
        entry = queue[originalIndex];
        queue.splice(originalIndex, 1);
      }
      // Clean up empty queues
      if (queue.length === 0 && key) {
        this.queues.delete(key);
      }
    }

    this.playerQueues.delete(address);

    // Start grace period for disconnects — player can reconnect and restore position
    if (disconnect && entry && key) {
      const timer = setTimeout(() => {
        this.gracePeriod.delete(address);
        logger.info('queue:grace-expired', { address });
      }, GRACE_PERIOD_MS);

      this.gracePeriod.set(address, {
        entry,
        originalIndex,
        queueKey: key,
        timer,
      });
    }

    logger.info('queue:left', { address, gracePeriod: disconnect && !!entry });
    return true;
  }

  /**
   * Try to match two players in the same tier+gameType queue.
   * Returns null if fewer than 2 players are waiting.
   * FIFO: first two players are matched.
   *
   * @concurrent-safe In-memory implementation is safe due to JS single-threaded execution.
   * Redis implementation MUST use Lua ZPOPMIN script for atomicity.
   */
  async tryMatch(tierId: number, gameType: GameType): Promise<MatchResult | null> {
    const key = queueKey(tierId, gameType);
    const queue = this.queues.get(key);
    if (!queue || queue.length < 2) return null;

    // Pop first two (FIFO) — length >= 2 guaranteed by guard above
    const p1 = queue.shift();
    const p2 = queue.shift();
    if (!p1 || !p2) {
      if (p1) queue.unshift(p1);
      return null;
    }

    // Clean up player tracking
    this.playerQueues.delete(p1.address);
    this.playerQueues.delete(p2.address);

    // Mark both as in duel
    this.inDuel.add(p1.address);
    this.inDuel.add(p2.address);

    // Clean up empty queue
    if (queue.length === 0) {
      this.queues.delete(key);
    }

    logger.info('queue:matched', {
      player1: p1.address,
      player2: p2.address,
      tierId,
      gameType,
      p1WaitMs: Date.now() - p1.joinedAt,
      p2WaitMs: Date.now() - p2.joinedAt,
    });

    return {
      player1: p1.address,
      player2: p2.address,
      tierId,
      gameType,
    };
  }

  /** Mark a player as no longer in a duel (after resolution or cancellation) */
  async clearDuel(address: `0x${string}`): Promise<void> {
    this.inDuel.delete(address);
  }

  /** Check if a player is in the queue (includes grace period) */
  async isInQueue(address: `0x${string}`): Promise<boolean> {
    return this.playerQueues.has(address) || this.gracePeriod.has(address);
  }

  /** Check if a player is in a grace period after disconnect */
  async isInGracePeriod(address: `0x${string}`): Promise<boolean> {
    return this.gracePeriod.has(address);
  }

  /** Check if a player is in a duel */
  async isInDuel(address: `0x${string}`): Promise<boolean> {
    return this.inDuel.has(address);
  }

  /** Get queue depth for a specific tier+gameType */
  async queueDepth(tierId: number, gameType: GameType): Promise<number> {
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

  /** Clear all queues (used during shutdown) */
  async clear(): Promise<void> {
    // Cancel all grace period timers to prevent leaks
    for (const { timer } of this.gracePeriod.values()) {
      clearTimeout(timer);
    }
    this.gracePeriod.clear();
    this.queues.clear();
    this.playerQueues.clear();
    this.inDuel.clear();
    logger.info('queue:cleared');
  }
}
