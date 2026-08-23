/**
 * In-memory duel state tracking.
 *
 * Mirrors on-chain duel state for fast lookups without RPC calls.
 * Updated by event processor when DuelCreated/DuelResolved/DuelCancelled events arrive.
 * On restart, state is reconstructed from on-chain events (see events/processor.ts).
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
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

export class DuelStateManager {
  private readonly duels = new Map<string, WorkerDuel>();
  /** Pending VRF: maps VRF requestId hex to duelId string */
  private readonly pendingVrf = new Map<string, string>();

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

  /** Get the duel ID for a VRF request */
  getDuelByVrfRequest(requestId: string): string | undefined {
    return this.pendingVrf.get(requestId);
  }

  /** Remove VRF tracking after resolution */
  clearVrfRequest(requestId: string): void {
    this.pendingVrf.delete(requestId);
  }

  /** Get all pending VRF request IDs associated with a duelId */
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

    if (cleaned > 0 || vrfCleaned > 0) {
      logger.debug('duel:cleanup', {
        cleaned,
        vrfCleaned,
        remaining: this.duels.size,
        pendingVrf: this.pendingVrf.size,
      });
    }
  }
}
