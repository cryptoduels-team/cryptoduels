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
import type { ErrorCode } from '@cryptoduels/shared/src/types/message.js';
import type { AuthenticatedWebSocket } from '../ws/types.js';

// ── Matchmaking ───────────────────────────────────────────────────────

export interface PlayerEntry {
  readonly address: string;
  readonly tierId: number;
  readonly gameType: number;
  readonly joinedAt: number;
}

export interface MatchResult {
  readonly player1: string;
  readonly player2: string;
  readonly tierId: number;
  readonly gameType: number;
}

export interface AddResult {
  readonly success: boolean;
  readonly position?: number;
  readonly errorCode?: ErrorCode;
  readonly errorMessage?: string;
}

export interface IMatchmakingQueue {
  addPlayer(address: string, tierId: number, gameType: number): Promise<AddResult>;
  removePlayer(address: string): Promise<boolean>;
  tryMatch(tierId: number, gameType: number): Promise<MatchResult | null>;
  clearDuel(address: string): Promise<void>;
  isInQueue(address: string): Promise<boolean>;
  isInDuel(address: string): Promise<boolean>;
  queueDepth(tierId: number, gameType: number): Promise<number>;
  getTotalWaiting(): Promise<number>;
  getTotalInDuel(): Promise<number>;
  clear(): Promise<void>;
}

// ── Duel State ────────────────────────────────────────────────────────

export interface WorkerDuel {
  readonly id: string;
  readonly player1: string;
  readonly player2: string;
  readonly gameType: number;
  readonly entryAmount: bigint;
  status: number; // WorkerDuelStatus
  seed: bigint | null;
  winner: string | null;
  readonly createdAt: number;
}

export interface IDuelStateManager {
  addDuel(duel: WorkerDuel): void;
  getDuel(duelId: string): WorkerDuel | undefined;
  resolveDuel(duelId: string, winner: string, seed: bigint): void;
  cancelDuel(duelId: string): void;
  trackVrfRequest(requestId: string, duelId: string): void;
  getDuelByVrfRequest(requestId: string): string | undefined;
  clearVrfRequest(requestId: string): void;
  getActiveDuels(): WorkerDuel[];
  clearPlayerDuels(address: string): void;
  cleanup(maxAgeMs?: number): void;
}

// ── Sessions ──────────────────────────────────────────────────────────

export interface ISessionManager {
  register(address: string, ws: AuthenticatedWebSocket): void;
  remove(address: string): void;
  get(address: string): AuthenticatedWebSocket | undefined;
  notifyPlayer(address: string, payload: object): boolean;
  notifyPlayers(addresses: string[], payload: object): void;
  get onlineCount(): number;
  values(): IterableIterator<AuthenticatedWebSocket>;
  entries(): IterableIterator<[string, AuthenticatedWebSocket]>;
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
