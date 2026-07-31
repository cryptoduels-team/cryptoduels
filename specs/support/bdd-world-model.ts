/**
 * Typed BDD World with extended state model.
 *
 * Extends the original BDDWorld with all fields required by the
 * reusable step definitions across every domain.
 */

import { World } from '@cucumber/cucumber';
import type { IWorldOptions } from '@cucumber/cucumber';
import { bootBDDWorker } from '../../apps/worker/tests/bdd-helpers.js';
import type { BDDPlayer, MatchResult } from '../../apps/worker/tests/bdd-helpers.js';
import type { MatchmakingQueue } from '../../apps/worker/src/matchmaking/queue.js';
import type { DuelCreator } from '../../apps/worker/src/duels/creator.js';
import type { MatchEventLog } from '../step-definitions/shared/types.js';

/** Mutable saga state tracked across steps in a scenario. */
export interface BDDSagaState {
  started: boolean;
  compensated: boolean | null;
}

/**
 * Full per-scenario state model for BDD scenarios.
 *
 * Every step definition that shares state reads/writes through these fields.
 */
export interface BDDWorldState {
  /** Primary test player (the "actor"). */
  player1: BDDPlayer | null;
  /** Secondary player for two-player scenarios. */
  player2: BDDPlayer | null;
  /** Wallet balance in USDC (BigInt, 6 decimals). */
  playerBalance: bigint;
  /** Result of the last matchmaking attempt. */
  match: MatchResult | null;
  /** Current tier for queue operations. */
  tier: number;
  /** In-memory saga tracking across steps. */
  saga: BDDSagaState;
  /** WebSocket messages emitted during the scenario. */
  wsMessages: Array<{ type: string; payload: Record<string, unknown> }>;
  /** Simulated on-chain events emitted during the scenario. */
  onChainEvents: Array<{ type: string; txHash: string }>;
  /** Current duel state tracked by duel-related steps. */
  duelState: { status: string; id: string } | null;
  /** Player status snapshot — avoids async worker calls in Then steps. */
  inQueue: boolean;
  inDuel: boolean;
  /** Queue global state — avoids async worker calls in Then steps. */
  queueEmpty: boolean;
  /** Event processing log for assertions. */
  eventLog: MatchEventLog;
  /** The BDD worker instance (queued or null). */
  worker: { readonly matchmaking: MatchmakingQueue; readonly duelCreator: DuelCreator; readonly cleanup: () => Promise<void> } | null;
}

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
    this._state = {
      player1: null,
      player2: null,
      playerBalance: 0n,
      match: null,
      tier: 1,
      saga: { started: false, compensated: null },
      wsMessages: [],
      onChainEvents: [],
      duelState: null,
      inQueue: false,
      inDuel: false,
      queueEmpty: true,
      eventLog: { handlerCalled: 0, notifiedPlayers: false, emitWSEvent: false, checkpoint: 0n },
      worker: null,
    };
  }

  get state(): BDDWorldState {
    return this._state;
  }

  set state(next: BDDWorldState) {
    Object.assign(this._state, next);
  }

  /** Get the active worker or throw if not booted. */
  getActiveWorker(): { readonly matchmaking: MatchmakingQueue; readonly duelCreator: DuelCreator } {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted — run Before hook first');
    }
    return { matchmaking: this.state.worker.matchmaking, duelCreator: this.state.worker.duelCreator };
  }

  /**
   * Shorthand for the matchmaking queue.
   * Throws if worker is still null.
   */
  get queue(): MatchmakingQueue {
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
}