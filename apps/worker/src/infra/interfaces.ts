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
import type { AuthenticatedWebSocket } from '../ws/types.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { ServerMessage, ErrorCode } from '@cryptoduels/shared/src/types/message.js';

// ── Matchmaking ───────────────────────────────────────────────────────

export interface PlayerEntry {
  readonly address: `0x${string}`;
  readonly tierId: number;
  readonly gameType: GameType;
  readonly joinedAt: number;
}

export interface MatchResult {
  readonly player1: `0x${string}`;
  readonly player2: `0x${string}`;
  readonly tierId: number;
  readonly gameType: GameType;
}

export type AddResult =
  | { readonly success: true; readonly position: number }
  | { readonly success: false; readonly errorCode: ErrorCode; readonly errorMessage: string };

export interface IMatchmakingQueue {
  addPlayer(address: `0x${string}`, tierId: number, gameType: GameType): Promise<AddResult>;
  removePlayer(address: `0x${string}`, disconnect?: boolean): Promise<boolean>;
  /** Get the queue info (tierId + gameType) for a player, or null if not in queue. */
  getPlayerQueueInfo(address: `0x${string}`): Promise<{ tierId: number; gameType: GameType } | null>;
  tryMatch(tierId: number, gameType: GameType): Promise<MatchResult | null>;
  clearDuel(address: `0x${string}`): Promise<void>;
  isInQueue(address: `0x${string}`): Promise<boolean>;
  isInGracePeriod(address: `0x${string}`): Promise<boolean>;
  isInDuel(address: `0x${string}`): Promise<boolean>;
  queueDepth(tierId: number, gameType: GameType): Promise<number>;
  getTotalWaiting(): Promise<number>;
  getTotalInDuel(): Promise<number>;
  clear(): Promise<void>;
}

// ── Duel State ────────────────────────────────────────────────────────

export interface WorkerDuel {
  readonly id: string;
  readonly player1: `0x${string}`;
  readonly player2: `0x${string}`;
  readonly gameType: GameType;
  readonly entryAmount: bigint;
  readonly status: number; // WorkerDuelStatus
  readonly seed: bigint | null;
  readonly winner: `0x${string}` | null;
  readonly createdAt: number;
}

export interface IDuelStateManager {
  addDuel(duel: WorkerDuel): void;
  getDuel(duelId: string): WorkerDuel | undefined;
  resolveDuel(duelId: string, winner: `0x${string}`, seed: bigint): void;
  cancelDuel(duelId: string): void;
  trackVrfRequest(requestId: string, duelId: string): void;
  getDuelByVrfRequest(requestId: string): string | undefined;
  clearVrfRequest(requestId: string): void;
  getVrfRequestsForDuel(duelId: string): string[];
  getActiveDuels(): WorkerDuel[];
  clearPlayerDuels(address: `0x${string}`): void;
  cleanup(maxAgeMs?: number): void;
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

// ── Nonce Queue ───────────────────────────────────────────────────────

export interface INonceQueue {
  sync(): Promise<void>;
  enqueue(
    id: string,
    execute: (nonce: number) => Promise<`0x${string}`>,
  ): Promise<`0x${string}`>;
  drain(timeoutMs?: number): Promise<void>;
  readonly pendingCount: number;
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
