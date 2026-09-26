/**
 * In-memory duel state tracking.
 *
 * Mirrors on-chain duel state for fast lookups without RPC calls.
 * Updated by event processor when DuelCreated/DuelResolved/DuelCancelled events arrive.
 * On restart, state is reconstructed from on-chain events (see events/processor.ts).
 *
 * Pending draw-seed records are persisted to Redis when available (key:
 * `pending-draw-seed:{duelId}`, TTL 30 min). A Redis-backed record survives
 * worker restarts so a draw that needs VRF resolution is not lost on deploy.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { Redis } from 'ioredis';
import { withJitter } from '../infra/jitter.js';
import { logger } from '../logger.js';

export const WorkerDuelStatus = {
  /** Waiting for VRF callback */
  ACTIVE: 'ACTIVE',
  /** VRF callback received, duel resolved */
  RESOLVED: 'RESOLVED',
  /** Duel cancelled (timeout, error, or player cancel) */
  CANCELLED: 'CANCELLED',
} as const;
export type WorkerDuelStatus = (typeof WorkerDuelStatus)[keyof typeof WorkerDuelStatus];

export interface WorkerDuel {
  readonly duelId: bigint;
  readonly player1: `0x${string}`;
  readonly player2: `0x${string}`;
  readonly gameType: GameType;
  readonly tierId: number;
  readonly entryAmount: bigint;
  readonly status: WorkerDuelStatus;
  readonly seed: bigint | null;
  readonly winner: `0x${string}` | null;
  readonly createdAt: number;
  readonly resolvedAt: number | null;
}

/** Record of a pending draw-seed resolution. */
export interface PendingDrawSeed {
  /** replayHash computed by the game resolver before the VRF request. */
  readonly replayHash: `0x${string}`;
  /** Wall-clock time (Date.now()) when the VRF seed was requested. */
  readonly requestedAt: number;
}

/**
 * Key pattern for pending draw-seed records in Redis.
 * `pending-draw-seed:{duelId}` with TTL matching the in-memory TTL.
 * Key prefix `cryptoduels:` is managed by the Redis client config.
 */
function drawSeedKey(duelId: string): string {
  return `pending-draw-seed:${duelId}`;
}

/** TTL for pending draw-seed records in Redis (30 min). */
const PENDING_DRAW_TTL_SECONDS = 30 * 60;

export interface DuelStateManagerDeps {
  /** Optional Redis client — if provided, pending draw-seed records are persisted. */
  redis?: Redis;
}

export class DuelStateManager {
  private readonly duels = new Map<string, WorkerDuel>();
  /** Pending VRF: maps VRF requestId hex to duelId string */
  private readonly pendingVrf = new Map<string, string>();
  /** Pending draw-seed resolution: duelId → { replayHash, requestedAt }. */
  private readonly pendingDrawSeed = new Map<string, PendingDrawSeed>();
  /** TTL for pending draw-seed records (30 min). */
  static readonly PENDING_DRAW_TTL_MS = 30 * 60 * 1000;

  constructor(private readonly deps?: DuelStateManagerDeps) {}

  /** Register a new duel from DuelCreated event */
  addDuel(duel: WorkerDuel): void {
    const key = duel.duelId.toString();
    this.duels.set(key, duel);
    logger.info('duel:tracked', {
      duelId: key,
      player1: duel.player1,
      player2: duel.player2,
      gameType: duel.gameType,
    });
  }

  /** Get a duel by ID */
  getDuel(duelId: string): WorkerDuel | undefined {
    return this.duels.get(duelId);
  }

  /** Check if a duel with the given bigint ID is tracked */
  hasDuel(duelId: bigint): boolean {
    return this.duels.has(duelId.toString());
  }

  /** Mark a duel as resolved */
  resolveDuel(duelId: string, winner: `0x${string}`, seed: bigint): void {
    const duel = this.duels.get(duelId);
    if (!duel) {
      logger.warn('duel:resolve_unknown', { duelId });
      return;
    }
    if (duel.status === WorkerDuelStatus.CANCELLED) {
      // VRF callback arrived after timeout cancellation — on-chain state is authoritative.
      // Allow the resolution to override the in-memory timeout cancellation.
      logger.warn('duel:resolve_overriding_cancelled', {
        duelId,
        note: 'Late VRF callback overriding timeout cancellation — on-chain resolution is authoritative',
      });
    } else if (duel.status !== WorkerDuelStatus.ACTIVE) {
      logger.warn('duel:resolve_not_active', { duelId, status: duel.status });
      return;
    }
    this.duels.set(duelId, {
      ...duel,
      status: WorkerDuelStatus.RESOLVED,
      winner,
      seed,
      resolvedAt: Date.now(),
    });
    logger.info('duel:resolved', { duelId, winner, gameType: duel.gameType });
  }

  /** Mark a duel as cancelled */
  cancelDuel(duelId: string): void {
    const duel = this.duels.get(duelId);
    if (!duel) {
      logger.warn('duel:cancel_unknown', { duelId });
      return;
    }
    this.duels.set(duelId, {
      ...duel,
      status: WorkerDuelStatus.CANCELLED,
      resolvedAt: Date.now(),
    });
    logger.info('duel:cancelled', { duelId });
  }

  /** Track a pending VRF request */
  trackVrfRequest(requestId: string, duelId: string): void {
    this.pendingVrf.set(requestId, duelId);
  }

  /**
   * Persist a pending draw-seed resolution (request sent, awaiting DuelSeedStored).
   *
   * Stores in Redis (when available) for durability across restarts, and keeps
   * the in-memory Map for fast local reads. On expiry in Redis the record
   * remains in-memory until TTL check in getPendingDrawSeed, preventing silent
   * loss of an in-flight draw resolution on worker restart.
   */
  async setPendingDrawSeed(duelId: string, replayHash: `0x${string}`): Promise<void> {
    this.pendingDrawSeed.set(duelId, { replayHash, requestedAt: Date.now() });

    // Also persist to Redis for durability across restarts.
    const { redis } = this.deps ?? {};
    if (!redis) return;

    try {
      await redis.hset(drawSeedKey(duelId), 'replayHash', replayHash);
      await redis.expire(drawSeedKey(duelId), withJitter(PENDING_DRAW_TTL_SECONDS));
    } catch (err) {
      logger.warn('duel:state:redis_draw_seed_set_failed', {
        duelId,
        error: err instanceof Error ? err.message : String(err),
        note: 'Pending draw-seed persisted in memory only',
      });
    }
  }

  /**
   * Retrieve a pending draw-seed record. Checks Redis first when available,
   * falls back to in-memory. Returns undefined if absent, expired, or stale.
   *
   * When a record is found only in Redis but missing from memory, it is loaded
   * from Redis. When a record is found in both, the TTL check still applies.
   */
  async getPendingDrawSeed(duelId: string): Promise<PendingDrawSeed | undefined> {
    // Try Redis first if available
    const { redis } = this.deps ?? {};
    if (redis) {
      try {
        const data = await redis.hgetall(drawSeedKey(duelId));
        if (data) {
          const replayHash = data.replayHash as `0x${string}` | undefined;
          const requestedAtStr = data.requestedAt;
          if (replayHash && requestedAtStr) {
            const requestedAt = Number(requestedAtStr);
            // TTL check — alert if near expiry to prevent silent loss
            if (Date.now() - requestedAt > DuelStateManager.PENDING_DRAW_TTL_MS) {
              logger.warn('duel:state:draw_seed_expired', {
                duelId,
                ageMs: Date.now() - requestedAt,
                ttlMs: DuelStateManager.PENDING_DRAW_TTL_MS,
                note: 'Pending draw-seed expired — alert monitoring',
              });
              // Clean up both stores
              this.pendingDrawSeed.delete(duelId);
              redis.del(drawSeedKey(duelId)).catch(() => {});
              return undefined;
            }
            // Populate in-memory for faster subsequent reads
            this.pendingDrawSeed.set(duelId, { replayHash, requestedAt });
            return { replayHash, requestedAt };
          }
        }
      } catch (err) {
        logger.warn('duel:state:redis_draw_seed_read_failed', {
          duelId,
          error: err instanceof Error ? err.message : String(err),
          note: 'Falling back to in-memory',
        });
      }
    }

    // Fallback to in-memory
    const rec = this.pendingDrawSeed.get(duelId);
    if (!rec) return undefined;
    if (Date.now() - rec.requestedAt > DuelStateManager.PENDING_DRAW_TTL_MS) {
      this.pendingDrawSeed.delete(duelId);
      return undefined;
    }
    return rec;
  }

  /**
   * Clear a pending draw-seed record (after successful resolveSkillDraw).
   * Removes from both in-memory and Redis.
   */
  async clearPendingDrawSeed(duelId: string): Promise<void> {
    this.pendingDrawSeed.delete(duelId);

    const { redis } = this.deps ?? {};
    if (!redis) return;

    try {
      await redis.del(drawSeedKey(duelId));
    } catch (err) {
      logger.warn('duel:state:redis_draw_seed_clear_failed', {
        duelId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /** Get all pending draw-seed entries for recovery scanning. */
  getAllPendingDrawSeeds(): Iterable<PendingDrawSeed> {
    return this.pendingDrawSeed.values();
  }

  /**
   * Scan Redis for pending draw-seed records that survived a restart.
   *
   * Returns an array of { duelId, replayHash, requestedAt } entries. This is
   * used by the bootstrap to resume pending draw resolutions after a restart.
   */
  async scanRedisPendingDrawSeeds(): Promise<
    Array<{ duelId: string; replayHash: `0x${string}`; requestedAt: number }>
  > {
    const { redis } = this.deps ?? {};
    if (!redis) return [];

    const results: Array<{ duelId: string; replayHash: `0x${string}`; requestedAt: number }> = [];

    try {
      // Use SCAN (not KEYS) to find matching keys without blocking Redis.
      // The cursor is opaque and may exceed Number.MAX_SAFE_INTEGER,
      // so keep it as a string throughout to avoid precision loss.
      let cursor = '0';
      do {
        const result: [string, string[]] = await redis.scan(
          cursor,
          'MATCH',
          'pending-draw-seed:*',
          'COUNT',
          100,
        );
        // Convert with String() so both numeric and string cursors resolve correctly.
        cursor = String(result[0]);
        const keys = result[1];

        for (const key of keys) {
          const duelId = key.replace('pending-draw-seed:', '');
          if (!duelId) continue;

          const data = await redis.hgetall(key);
          if (data?.replayHash && data.requestedAt) {
            const replayHash = data.replayHash as `0x${string}`;
            const requestedAt = Number(data.requestedAt);

            // Skip expired entries — already covered by TTL, but explicit check
            if (Date.now() - requestedAt > DuelStateManager.PENDING_DRAW_TTL_MS) {
              logger.info('duel:state:draw_seed_expired_on_scan', {
                duelId,
                ageMs: Date.now() - requestedAt,
                note: 'Skipped expired draw-seed during recovery scan',
              });
              await redis.del(key).catch(() => {});
              continue;
            }

            results.push({ duelId, replayHash, requestedAt });
            // Populate in-memory cache
            this.pendingDrawSeed.set(duelId, { replayHash, requestedAt });
          }
        }
      } while (cursor !== '0');
    } catch (err) {
      logger.error('duel:state:scan_redis_failed', {
        error: err instanceof Error ? err.message : String(err),
        note: 'Recovery scan failed — pending draw-seeds will be missed on restart',
      });
    }

    return results;
  }

  /** Get the number of pending draw-seed records (for monitoring). */
  get pendingDrawSeedCount(): number {
    return this.pendingDrawSeed.size;
  }

  /** Get the duel ID for a VRF request */
  getDuelByVrfRequest(requestId: string): string | undefined {
    return this.pendingVrf.get(requestId);
  }

  /** Remove VRF tracking after resolution */
  clearVrfRequest(requestId: string): void {
    this.pendingVrf.delete(requestId);
  }

  /**
   * Get all pending VRF request IDs associated with a duelId.
   *
   * Linear scan is deliberate: pendingVrf holds only unresolved VRF requests,
   * which is a small, self-clearing set, and the only caller is the periodic
   * duel reaper, so a second reverse index would add state that can drift from
   * this one for no measurable gain.
   */
  getVrfRequestsForDuel(duelId: string): string[] {
    const results: string[] = [];
    for (const [reqId, trackedDuelId] of this.pendingVrf) {
      if (trackedDuelId === duelId) {
        results.push(reqId);
      }
    }
    return results;
  }

  /** Get all active duels */
  getActiveDuels(): WorkerDuel[] {
    return Array.from(this.duels.values()).filter((d) => d.status === WorkerDuelStatus.ACTIVE);
  }

  /** Number of tracked duels */
  get trackedCount(): number {
    return this.duels.size;
  }

  /** Number of pending VRF requests */
  get pendingVrfCount(): number {
    return this.pendingVrf.size;
  }

  /**
   * Check if a player has an active duel in the worker state.
   */
  hasActiveDuel(address: `0x${string}`): boolean {
    const normalized = address.toLowerCase();
    for (const duel of this.duels.values()) {
      if (
        duel.status === WorkerDuelStatus.ACTIVE &&
        (duel.player1.toLowerCase() === normalized || duel.player2.toLowerCase() === normalized)
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Clear all duels involving a specific player address.
   * Used when on-chain state shows the player is NOT in a duel
   * but in-memory state still has stale ACTIVE entries.
   */
  clearPlayerDuels(address: `0x${string}`): void {
    const normalized = address.toLowerCase();
    const toDelete: string[] = [];
    for (const [key, duel] of this.duels) {
      if (
        duel.status === WorkerDuelStatus.ACTIVE &&
        (duel.player1.toLowerCase() === normalized || duel.player2.toLowerCase() === normalized)
      ) {
        toDelete.push(key);
      }
    }
    for (const key of toDelete) {
      this.duels.delete(key);
      logger.info('duel:stale_cleared', { duelId: key, player: normalized });
    }
  }

  /** Cleanup resolved/cancelled duels older than maxAge (milliseconds) */
  cleanup(maxAgeMs: number = 60 * 60 * 1000): void {
    const cutoff = Date.now() - maxAgeMs;
    let cleaned = 0;
    for (const [key, duel] of this.duels) {
      if (duel.status !== WorkerDuelStatus.ACTIVE && duel.resolvedAt && duel.resolvedAt < cutoff) {
        this.duels.delete(key);
        cleaned++;
      }
    }

    // GC stale VRF tracking entries — remove any that reference duels no longer tracked
    let vrfCleaned = 0;
    for (const [reqId, duelId] of this.pendingVrf) {
      if (!this.duels.has(duelId)) {
        this.pendingVrf.delete(reqId);
        vrfCleaned++;
      }
    }

    // GC pending draw-seed entries for resolved/cancelled duels
    let drawCleaned = 0;
    for (const [duelId] of this.pendingDrawSeed) {
      const duel = this.duels.get(duelId);
      if (!duel || duel.status !== WorkerDuelStatus.ACTIVE) {
        this.pendingDrawSeed.delete(duelId);
        drawCleaned++;
      }
    }

    if (cleaned > 0 || vrfCleaned > 0 || drawCleaned > 0) {
      logger.debug('duel:cleanup', {
        cleaned,
        vrfCleaned,
        drawSeedCleaned: drawCleaned,
        remaining: this.duels.size,
        pendingVrf: this.pendingVrf.size,
        pendingDrawSeed: this.pendingDrawSeed.size,
      });
    }
  }
}
