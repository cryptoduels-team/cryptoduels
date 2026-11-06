/**
 * TestableDuelState — thin wrapper around production DuelStateManager for BDD tests.
 *
 * Provides string IDs for BDD scenarios (e.g. "DUEL-00001") that map to bigint
 * internally. All business logic passes through to real DuelStateManager.
 *
 * A4: Infrastructure — TestableDuelState (wraps production)
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { WorkerDuel } from '../src/duels/state.js';
import { DuelStateManager, WorkerDuelStatus } from '../src/duels/state.js';

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Status alias matching the BDD string representation.
 *
 * It is the union of everything production can hold (ACTIVE, RESOLVED,
 * CANCELLED, EXPIRED) plus the two saga stages that only exist in a scenario
 * (WAITING, MATCHED). EXPIRED must be here or `toDuck` cannot represent a
 * production duel that expired — it would cast an 'EXPIRED' string into a type
 * that does not contain it, and any exhaustive switch on `DuelStatus` would
 * silently miss the case.
 */
export type DuelStatus = 'ACTIVE' | 'RESOLVED' | 'CANCELLED' | 'EXPIRED' | 'WAITING' | 'MATCHED';

export interface DuelRecord {
  readonly duelId: string;
  readonly player1: `0x${string}`;
  readonly player2: `0x${string}`;
  readonly gameType: GameType;
  readonly tierId: number;
  readonly entryAmount: bigint;
  readonly status: DuelStatus;
  readonly seed: bigint | null;
  readonly winner: `0x${string}` | null;
  readonly createdAt: number;
  readonly resolvedAt: number | null;
}

/**
 * Map BDD duel vocabulary onto the statuses the production record understands.
 *
 * `WAITING` (duel created, no opponent yet) and `MATCHED` (both players known,
 * saga in flight) are saga stages, not production statuses. Production only
 * knows ACTIVE | RESOLVED | CANCELLED | EXPIRED, so both collapse to ACTIVE.
 * Everything else is already a production status and passes through unchanged.
 */
export function toProductionStatus(status: DuelStatus): WorkerDuelStatus {
  switch (status) {
    case 'WAITING':
    case 'MATCHED':
      return WorkerDuelStatus.ACTIVE;
    case 'ACTIVE':
      return WorkerDuelStatus.ACTIVE;
    case 'RESOLVED':
      return WorkerDuelStatus.RESOLVED;
    case 'CANCELLED':
      return WorkerDuelStatus.CANCELLED;
    case 'EXPIRED':
      return WorkerDuelStatus.EXPIRED;
  }
}

// ── TestableDuelState ────────────────────────────────────────────────────────

export class TestableDuelState {
  private inner = new DuelStateManager();

  /** Next sequential bigint assigned to duels */
  private nextId = 1n;
  /** Bidirectional mapping stringId ↔ bigint */
  private readonly stringToBigMap = new Map<string, bigint>();
  private readonly bigToStringMap = new Map<string, string>();

  /** Convert string ID → bigint, or generate new */
  private toBigInt(duelId: string): bigint {
    const existing = this.stringToBigMap.get(duelId);
    if (existing !== undefined) return existing;
    const id = this.nextId++;
    this.stringToBigMap.set(duelId, id);
    this.bigToStringMap.set(id.toString(), duelId);
    return id;
  }

  /** Convert bigint → string */
  private toString(bigId: bigint): string {
    return this.bigToStringMap.get(bigId.toString()) ?? bigId.toString();
  }

  /** Register a new duel (delegates to production DuelStateManager) */
  addDuel(
    duelIdOrDuel: string | WorkerDuel,
    _player1?: `0x${string}`,
    _player2?: `0x${string}`,
    gameType?: GameType,
    tierId?: number,
    entryAmount?: bigint,
  ): void {
    // Support both production addDuel(WorkerDuel) and TestableDuelState.addDuel(string, ...) signatures.
    let realDuel: WorkerDuel;
    if (typeof duelIdOrDuel === 'string') {
      const bigId = this.toBigInt(duelIdOrDuel);
      realDuel = {
        duelId: bigId,
        player1: _player1!,
        player2: _player2!,
        gameType: gameType!,
        tierId: tierId!,
        entryAmount: entryAmount!,
        status: WorkerDuelStatus.ACTIVE,
        seed: null,
        winner: null,
        createdAt: Date.now(),
        resolvedAt: null,
      };
    } else {
      // Production signature: addDuel(WorkerDuel). Just pass through.
      realDuel = duelIdOrDuel;
    }
    this.inner.addDuel(realDuel);
  }

  /** Resolve a duel (delegates to production DuelStateManager) */
  resolveDuel(duelId: string, winner: `0x${string}`, seed: bigint): void {
    const bigId = this.toBigInt(duelId);
    this.inner.resolveDuel(bigId.toString(), winner, seed);
  }

  /** Cancel a duel (delegates to production DuelStateManager) */
  cancelDuel(duelId: string): void {
    const bigId = this.toBigInt(duelId);
    this.inner.cancelDuel(bigId.toString());
  }

  /** Whether a duel is tracked (delegates to production DuelStateManager) */
  hasDuel(duelId: string | bigint): boolean {
    if (typeof duelId === 'bigint') {
      return this.inner.hasDuel(duelId);
    }
    const bigId = this.stringToBigMap.get(duelId);
    return this.inner.hasDuel(bigId ?? BigInt(duelId));
  }

  /** Get a duel by string ID */
  getDuel(duelId: string): DuelRecord | undefined {
    const bigId = this.stringToBigMap.get(duelId);
    const raw = this.inner.getDuel(bigId?.toString() ?? duelId);
    if (!raw) return undefined;
    return this.toDuck(raw);
  }

  /** Get all active duels */
  getActiveDuels(): DuelRecord[] {
    return this.inner.getActiveDuels().map((raw) => this.toDuck(raw));
  }

  /** Clear all ACTIVE duels for a player */
  clearPlayerDuels(address: `0x${string}`): void {
    this.inner.clearPlayerDuels(address);
  }

  /** Number of tracked duels (production count) */
  get trackedCount(): number {
    return this.inner.trackedCount;
  }

  /** Number of pending VRF requests (production count) */
  get pendingVrfCount(): number {
    return this.inner.pendingVrfCount;
  }

  /**
   * Get the VRF request IDs associated with a duel.
   * Useful for BDD scenarios that need to check VRF state.
   */
  getVrfRequestsForDuel(duelId: string): string[] {
    return this.inner.getVrfRequestsForDuel(duelId);
  }

  /** Get VRF requests for all duels (for BDD inspection) */
  getAllVrfRequests(): Map<string, string[]> {
    const result = new Map<string, string[]>();
    for (const [stringId] of this.stringToBigMap) {
      const requests = this.inner.getVrfRequestsForDuel(stringId);
      if (requests.length > 0) {
        result.set(stringId, requests);
      }
    }
    return result;
  }

  /**
   * Set a duel's status directly (for BDD scenarios that need arbitrary states).
   *
   * `WAITING` and `MATCHED` are BDD vocabulary: they describe where a duel is in
   * the saga, which the production record does not model. Production's
   * `WorkerDuelStatus` is exactly ACTIVE | RESOLVED | CANCELLED | EXPIRED, and
   * writing anything else into the record makes `statusToNumber` throw
   * (`Unknown status: WAITING`) or `cancelDuel` refuse the transition
   * (`production state is "MATCHED"`).
   *
   * Both mean "the duel exists and is in flight", which is production `ACTIVE`.
   * The saga detail lives in the BDD scenario state, not in the production
   * record, so no information is lost.
   */
  setDuelStatus(duelId: string, status: DuelStatus): void {
    const bigId = this.stringToBigMap.get(duelId);
    const key = bigId?.toString() ?? duelId;
    const raw = this.inner.getDuel(key);
    if (raw) {
      (raw as { status: WorkerDuelStatus }).status = toProductionStatus(status);
    }
  }

  /** Reset all state */
  reset(): void {
    // Recreate the production manager — clears every duel/VRF entry without
    // reaching into private fields. BDD scenarios get a pristine state.
    this.inner = new DuelStateManager();
    this.stringToBigMap.clear();
    this.bigToStringMap.clear();
    this.nextId = 1n;
  }

  // ── Internal mapping ───────────────────────────────────────────────────

  private toDuck(raw: WorkerDuel): DuelRecord {
    return {
      duelId: this.toString(raw.duelId),
      player1: raw.player1,
      player2: raw.player2,
      gameType: raw.gameType,
      tierId: raw.tierId,
      entryAmount: raw.entryAmount,
      status: raw.status as DuelStatus,
      seed: raw.seed,
      winner: raw.winner,
      createdAt: raw.createdAt,
      resolvedAt: raw.resolvedAt,
    };
  }
}
