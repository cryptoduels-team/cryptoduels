/**
 * BDD World — Class and helpers.
 *
 * Contains the BDDWorld class with typed getters and lifecycle helpers.
 * Re-exports types from bdd-world-types.ts and the initial state factory
 * from bdd-world-initial.ts for backward compatibility.
 *
 * This file stays under the GGA 400-line cap by delegating:
 * - Type definitions → bdd-world-types.ts
 * - Initial state → bdd-world-initial.ts
 */

import type { IWorldOptions } from '@cucumber/cucumber';
import { World } from '@cucumber/cucumber';
import type { ChessGameManager } from '../../apps/worker/src/chess/game-manager.js';
import type { ChessGameResult } from '../../apps/worker/src/chess/types.js';
import type { DuelCreator } from '../../apps/worker/src/duels/creator.js';
import type { IMatchmakingQueue } from '../../apps/worker/src/infra/interfaces.js';
import { createInitialState, generateDuelId } from './bdd-world-initial.js';
import type { BDDWorldState } from './bdd-world-types.js';

// ── Duel lifecycle status ──────────────────────────────────────────
//
// Declared here because this module uses the value, not just re-exports it.
// A second copy exists in bdd-world-types.ts; the two drifted apart once
// (`EXPIRED` landed in one and not the other, and the step whitelist then
// rejected a state the worker really reaches). A parity test in
// specs/support/bdd-world-model.test.ts keeps them equal, which is the part
// that was actually missing.
export const DuelLifecycleStatus = {
  WAITING: 'WAITING',
  MATCHED: 'MATCHED',
  ACTIVE: 'ACTIVE',
  RESOLVED: 'RESOLVED',
  CANCELLED: 'CANCELLED',
  EXPIRED: 'EXPIRED',
} as const;

// Type alias derived from the const above — keeps value and type in one place.
export type DuelLifecycleStatus = (typeof DuelLifecycleStatus)[keyof typeof DuelLifecycleStatus];

// ── Type re-exports for backward compatibility ───────────────────
// Consumers import from this file — the re-exports keep the path intact.

export type { BDDWorldState } from './bdd-world-types.js';

/**
 * Typed Cucumber World with strong shape guarantees.
 *
 * Provides a clean mutable state object and typed getters so that
 * step definitions avoid casting `this` everywhere.
 */
export class BDDWorld extends World {
  private _state: BDDWorldState;

  constructor(options: IWorldOptions) {
    super(options);
    this._state = createInitialState();
  }

  get state(): BDDWorldState {
    return this._state;
  }

  set state(next: BDDWorldState) {
    Object.assign(this._state, next);
  }

  /** Get the active worker or throw if not booted. */
  getActiveWorker(): {
    readonly matchmaking: IMatchmakingQueue;
    readonly duelCreator: DuelCreator;
  } {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted — run Before hook first');
    }
    return {
      matchmaking: this.state.worker.matchmaking,
      duelCreator: this.state.worker.duelCreator,
    };
  }

  /**
   * Shorthand for the matchmaking queue.
   * Throws if worker is still null.
   */
  get queue(): IMatchmakingQueue {
    const w = this.state.worker;
    if (!w) {
      throw new Error('BDD worker not booted — run Before hook first');
    }
    return w.matchmaking;
  }

  /**
   * Shorthand for the duel creator.
   * Throws if worker is still null.
   */
  get duelCreatorInstance(): DuelCreator {
    const w = this.state.worker;
    if (!w) {
      throw new Error('BDD worker not booted — run Before hook first');
    }
    return w.duelCreator;
  }

  // ══════════════════════════════════════════════════════════════════
  // Lifecycle helpers (used by 02-duel-lifecycle step defs)
  // ══════════════════════════════════════════════════════════════════

  /**
   * Get the active duel or create a default one (BDD-safe).
   * Used by lifecycle step defs that need a duel but may not have a Given step creating one.
   */
  getOrCreateDuel(status?: DuelLifecycleStatus) {
    if (this._state.duel) return this._state.duel;
    const duelId = generateDuelId();
    const p1 = '0x0000000000000000000000000000000000000001';
    const p2 = '0x0000000000000000000000000000000000000002';
    this._state.duel = {
      duelId,
      player1: p1,
      player2: p2,
      gameType: 0,
      tierId: 1,
      entryAmount: 2_000_000n,
      status: status ?? DuelLifecycleStatus.WAITING,
      previousStatus: null,
    };
    return this._state.duel;
  }

  /** Create a mock duel in lifecycle state. */
  createDuel(
    player1: string,
    player2: string,
    gameType: number,
    tierId: number,
    entryAmount: bigint,
    status?: DuelLifecycleStatus,
  ) {
    if (this._state.duel) {
      // Update existing duel instead of creating new — only override fields
      // when explicitly provided (undefined = keep existing value).
      this._state.duel.player1 = player1;
      this._state.duel.player2 = player2;
      this._state.duel.gameType = gameType ?? this._state.duel.gameType;
      this._state.duel.tierId = tierId ?? this._state.duel.tierId;
      this._state.duel.entryAmount = entryAmount ?? this._state.duel.entryAmount;
      if (status !== undefined) {
        this._state.duel.status = status;
      }
    } else {
      this._state.duel = {
        duelId: generateDuelId(),
        player1,
        player2,
        gameType,
        tierId,
        entryAmount,
        status: status ?? DuelLifecycleStatus.WAITING,
        previousStatus: null,
      };
    }
    // Auto-sync to TestableDuelState so production-first Then steps can verify
    this.syncDuelToProduction();
  }

  /** Transitions the duel through an allowed lifecycle transition. */
  transitionDuel(from: DuelLifecycleStatus, to: DuelLifecycleStatus): DuelLifecycleStatus {
    // Validate transition — allowed transitions per the saga workflow:
    //   WAITING → MATCHED | CANCELLED
    //   MATCHED → ACTIVE  | CANCELLED
    //   ACTIVE  → RESOLVED
    //   CANCELLED → RESOLVED  (late VRF callback can override)
    //   RESOLVED  → [] (terminal)
    const allowed: Record<DuelLifecycleStatus, DuelLifecycleStatus[]> = {
      [DuelLifecycleStatus.WAITING]: [DuelLifecycleStatus.MATCHED, DuelLifecycleStatus.CANCELLED],
      [DuelLifecycleStatus.MATCHED]: [DuelLifecycleStatus.ACTIVE, DuelLifecycleStatus.CANCELLED],
      [DuelLifecycleStatus.ACTIVE]: [DuelLifecycleStatus.RESOLVED, DuelLifecycleStatus.EXPIRED],
      [DuelLifecycleStatus.CANCELLED]: [DuelLifecycleStatus.RESOLVED],
      [DuelLifecycleStatus.RESOLVED]: [],
      // Terminal: an expired duel is refunded, it does not come back.
      [DuelLifecycleStatus.EXPIRED]: [],
    };
    const valid = allowed[from]?.includes(to);
    if (!valid) {
      throw new Error(`InvalidTransitionError: ${from} -> ${to} is not allowed`);
    }
    if (this._state.duel) {
      this._state.duel.previousStatus = this._state.duel.status;
      this._state.duel.status = to;
    }
    return to;
  }

  /** Record an error in the saga tracking state. */
  recordSagaError(error: string) {
    this._state.saga.errors.push(error);
  }

  /** Record a compensation step that the saga performed. */
  recordCompensation(step: string) {
    this._state.saga.compensation.push(step);
  }

  /** Record a VRF seed and request ID. */
  recordVRFSeed(seed: bigint, requestId: string) {
    this._state.vrf.seed = seed;
    this._state.vrf.requestId = requestId;
  }

  /** Mark the VRF callback as processed. */
  markVRFProcessed() {
    this._state.vrf.processed = true;
  }

  /** Push a WS notification into the lifecycle notifications array. */
  recordWSNotification(type: string, payload: Record<string, unknown>) {
    this._state.notifications.push({ type, payload });
  }

  /** Check if a notification of a given type has been recorded. */
  hasWSNotification(type: string): boolean {
    return this._state.notifications.some((n) => n.type === type);
  }

  /** Get the payload of a notification by type (most recent). */
  getWSNotification(type: string): Record<string, unknown> | undefined {
    return this._state.notifications.find((n) => n.type === type)?.payload;
  }

  /** Record an on-chain event into the lifecycle event log. */
  recordChainEvent(name: string, data: Record<string, unknown>) {
    this._state.chainEvents.push({ name, data });
  }

  /** Check if an event with a given name has been recorded. */
  hasChainEvent(name: string): boolean {
    return this._state.chainEvents.some((e) => e.name === name);
  }

  /** Update inDuel state with locked + source. */
  setInDuel(locked: boolean, source: 'on-chain' | 'redis' | 'recovery' | null) {
    this._state.inDuelState = { ...this._state.inDuelState, locked, source };
  }

  /** Store a Redis key for lifecycle assertions. */
  setRedisKey(key: string, value: string) {
    this._state.redisKeys.set(key, value);
  }

  /** Get a stored Redis key value. */
  getRedisKey(key: string): string | undefined {
    return this._state.redisKeys.get(key);
  }

  // ══════════════════════════════════════════════════════════════════
  // Chess resolution helpers (used by game-resolution step defs)
  // ══════════════════════════════════════════════════════════════════

  /** Get the active chess game manager or throw if not initialized. */
  getChessManager(): ChessGameManager {
    if (!this.state.chessManager) {
      throw new Error('Chess game manager not initialized — run a chess Before hook');
    }
    return this.state.chessManager;
  }

  /** Record a chess game result from the game end callback. */
  recordChessGameResult(result: ChessGameResult) {
    this.state.chessGameResult = result;
  }

  /**
   * Sync the current BDD duel state to TestableDuelState (production).
   * If the duel doesn't exist there, it's created. If it exists, status
   * and mutable fields (gameType, entryAmount, tierId) are synced.
   * Seeds vault USDC balance for both players so mock saga can deposit escrow.
   */
  syncDuelToProduction() {
    const duel = this._state.duel;
    if (!duel) return;
    const capa1 = this._state.testCapa1;
    if (!capa1?.duelState) return;

    const existing = capa1.duelState.getDuel(duel.duelId);
    if (!existing) {
      if (this._state.worker?.vault) {
        const vault = this._state.worker.vault;
        const entry = duel.entryAmount;
        if (vault.getUsdcBalance(duel.player1 as `0x${string}`) < entry) {
          vault.seedUsdcBalance(duel.player1 as `0x${string}`, entry * 2n);
        }
        if (duel.player2 && vault.getUsdcBalance(duel.player2 as `0x${string}`) < entry) {
          vault.seedUsdcBalance(duel.player2 as `0x${string}`, entry * 2n);
        }
      }
      capa1.duelState.addDuel(
        duel.duelId,
        duel.player1 as `0x${string}`,
        (duel.player2 || '0x0000000000000000000000000000000000000000') as `0x${string}`,
        duel.gameType as any,
        duel.tierId,
        duel.entryAmount,
      );
    }
    if (duel.previousStatus !== duel.status) {
      capa1.duelState.setDuelStatus(duel.duelId, duel.status);
    }
  }
}
