/**
 * Service interfaces — contracts for swappable implementations.
 *
 * Each interface mirrors the public API of its concrete class.
 * The composition root (index.ts) selects the implementation
 * based on config (e.g., REDIS_URL present → Redis impl, else in-memory).
 *
 * This enables:
 * - In-memory for local dev / tests (zero Redis dependency)
 * - Redis for production / multi-instance
 * - Mock implementations for unit tests
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { ErrorCode, ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import type { AuthenticatedWebSocket } from '../ws/types.js';

// ── Matchmaking ───────────────────────────────────────────────────────

export interface PlayerEntry {
  readonly address: `0x${string}`;
  readonly tierId: number;
  /** Concrete game when explicit; `undefined` = instant-mode bucket (random at pair time). */
  readonly gameType: GameType | undefined;
  readonly joinedAt: number;
}

export interface MatchResult {
  readonly player1: `0x${string}`;
  readonly player2: `0x${string}`;
  readonly tierId: number;
  /** Always concrete — instant-mode pairs receive a random game resolved by `tryMatch`. */
  readonly gameType: GameType;
  /** True when players came from different tiers (cross-tier matching). */
  readonly crossTier?: boolean;
}

/** Duel metadata stored in the inDuel map — tracks partner for the pair invariant. */
export interface DuelEntry {
  readonly tierId: number;
  readonly gameType: GameType;
  readonly partner: `0x${string}`;
}

export type AddResult =
  | { readonly success: true; readonly position: number }
  | { readonly success: false; readonly errorCode: ErrorCode; readonly errorMessage: string };

/**
 * Immutable queue interface for matchmaking.
 *
 * `gameType: GameType | undefined` on `PlayerEntry`, `DuelEntry`, and `MatchResult`
 * fields signifies instant-mode: the player's game is not known until pair time,
 * when `tryMatch` / `tryMatchTiered` assigns a random concrete game type.
 * After matching, `MatchResult.gameType` is always concrete (never `undefined`).
 */
export interface IMatchmakingQueue {
  /**
   * Adds a player to the matchmaking queue.
   * @param gameType Concrete `GameType` for a specific game, or `undefined`
   *   for instant-mode pool — both players omitting `gameType` share the same
   *   bucket and a random game is assigned at `tryMatch` time.
   */
  addPlayer(
    address: `0x${string}`,
    tierId: number,
    gameType: GameType | undefined,
  ): Promise<AddResult>;
  removePlayer(address: `0x${string}`, disconnect?: boolean): Promise<boolean>;
  /** Get the queue info (tierId + gameType) for a player, or null if not in queue. */
  getPlayerQueueInfo(
    address: `0x${string}`,
  ): Promise<{ tierId: number; gameType: GameType | undefined } | null>;
  /**
   * Tries to match two players in the (tierId, gameType) bucket.
   * @param gameType Concrete `GameType` to match against, or `undefined` for
   *   the instant-mode bucket — when matched, the returned `MatchResult.gameType`
   *   is a randomly resolved concrete `GameType`.
   */
  tryMatch(tierId: number, gameType: GameType | undefined): Promise<MatchResult | null>;
  /**
   * Tries to match two players in the (tierId, gameType) bucket, falling back
   * to tier+1 and tier-1 when no same-tier pair exists (cross-tier matching).
   * Returns { crossTier: true } when players come from different tiers.
   * Divergence: the in-memory adapter implements the tier±1 fallback; the Redis
   * adapter currently matches same-tier only (no crossTier result).
   */
  tryMatchTiered(tierId: number, gameType: GameType | undefined): Promise<MatchResult | null>;
  clearDuel(address: `0x${string}`): Promise<void>;
  isInQueue(address: `0x${string}`): Promise<boolean>;
  isInGracePeriod(address: `0x${string}`): Promise<boolean>;
  isInDuel(address: `0x${string}`): Promise<boolean>;
  /** Get the partner address for a player in an active duel, or null. */
  getDuelPartner(address: `0x${string}`): Promise<`0x${string}` | null>;
  queueDepth(tierId: number, gameType: GameType | undefined): Promise<number>;
  getTotalWaiting(): Promise<number>;
  getTotalInDuel(): Promise<number>;
  clear(): Promise<void>;
  /**
   * Test-only accessor: places a player in inDuel/matchedPlayers state without a queue entry.
   *
   * No real flow produces "in inDuel with partner while not queued" (clearDuel(p2) also clears p1),
   * so BDD scenarios use this seam to rebuild a partial inDuel entry and exercise the
   * ALREADY_IN_DUEL gate. Normalizes the address like every other queue method.
   * gameType sentinel: GameType.COIN_FLIP (0). Optional: provided by impls whose state the
   * BDD harness runs against (in-memory); call sites must guard and fail loudly if absent.
   */
  setInDuelForTest?(address: `0x${string}`, tierId: number, partner: `0x${string}`): Promise<void>;
}

// ── Sessions ──────────────────────────────────────────────────────────

export interface ISessionManager {
  register(address: `0x${string}`, ws: AuthenticatedWebSocket): void;
  remove(address: `0x${string}`): void;
  get(address: `0x${string}`): AuthenticatedWebSocket | undefined;
  notifyPlayer(address: `0x${string}`, payload: ServerMessage): boolean;
  notifyPlayers(addresses: `0x${string}`[], payload: ServerMessage): void;
  get onlineCount(): number;
  values(): IterableIterator<AuthenticatedWebSocket>;
  entries(): IterableIterator<[`0x${string}`, AuthenticatedWebSocket]>;
  closeAll(code: number, reason: string): void;
}

// ── Checkpoint Store ──────────────────────────────────────────────────

export interface ICheckpointStore {
  /** Get the last processed block number. Returns 0n if not set. */
  getLastProcessedBlock(): Promise<bigint>;
  /** Set the last processed block. Only updates if newBlock > current. */
  setLastProcessedBlock(block: bigint): Promise<void>;
}

/**
 * In-memory checkpoint store (default when no Redis).
 * State is lost on restart — EventListener falls back to reconciliation.
 */
export class InMemoryCheckpointStore implements ICheckpointStore {
  private block = 0n;

  async getLastProcessedBlock(): Promise<bigint> {
    return this.block;
  }

  async setLastProcessedBlock(block: bigint): Promise<void> {
    if (block > this.block) {
      this.block = block;
    }
  }
}
