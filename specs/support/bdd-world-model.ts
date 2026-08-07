/**
 * Typed BDD World — class and constructor only.
 *
 * Type definitions live in bdd-world-types.ts to stay under GGA 400-line cap.
 * This file re-exports everything from the types file for backward compatibility.
 */

import { World } from '@cucumber/cucumber';
import type { IWorldOptions } from '@cucumber/cucumber';
import { bootBDDWorker } from '../../apps/worker/tests/bdd-helpers.js';

// Re-export all types for backward compatibility
export * from './bdd-world-types.js';
import type { BDDWorldState, DuelLifecycleStatus } from './bdd-world-types.js';
export type { BDDWorldState, DuelLifecycleStatus };

let duelIdCounter = 0;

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
    const initial = {
      player1: null,
      player2: null,
      playerBalance: 0n,
      match: null,
      tier: 1,
      gameType: undefined,
      saga: { started: false, compensated: null, completed: false, failed: false, compensation: [], errors: [], retries: 0, maxRetries: 3 },
      wsMessages: [],
      onChainEvents: [],
      duelState: null,
      inQueue: false,
      inDuel: false,
      queueEmpty: true,
      lastErrorCode: null,
      removeResult: null,
      eventLog: { handlerCalled: 0, notifiedPlayers: false, emitWSEvent: false, checkpoint: 0n },
      worker: null,
      duel: null,
      vrf: { seed: null, requestId: null, processed: false, isDuplicate: false, lateCallback: false, rpcFailureCount: 0, pending: false, timeoutMs: 0, timedOut: false, mappingStored: false },
      cancellation: { reason: null, refundAmount: null, mutual: false, unilateral: false, maxRetriesExhausted: false },
      inDuelState: { locked: false, source: null, releaseReason: null, emergencyRelease: false, syncDiscrepancy: false },
      notifications: [],
      chainEvents: [],
      redisKeys: new Map(),
      replayCount: 0,
      redisBackend: 'in-memory',
      timeoutState: null,
      stalePlayers: [],
      pendingTimeoutCount: 0,
      matchHistory: [],
      graceState: { address: null, disconnected: false, expired: false },
      fakeTimersInstalled: false,
      wsBackoff: null,
      redisWorker: null,
      authResult: undefined,
      verifierMessage: undefined,
      verifierSignature: undefined,
      verifierNonce: undefined,
      verifierChainId: undefined,
      nonceGenerated: undefined,
      nonceConsumedValue: null,
      bddAuthHelper: undefined,
      prizeCalc: null,
      drawRefund: null,
      feeSplit: null,
      invariantResults: null,
      chessManager: null,
      chessGameState: { duelId: null, whiteAddress: null, blackAddress: null, status: null, whiteTimeMs: 0, blackTimeMs: 0, moveCount: 0 },
      chessGameResult: null,
      chessMoveResult: null,
      timingAnalysis: null,
      pong: null,
      wsLastSentMessage: null,
      wsLastServerMessage: null,
      wsValidationResult: null,
      wsCloseCode: null,
      wsValidationError: null,
      wsCorrelationIdHistory: new Map(),
      wsRateLimitResult: null,
      wsRateLimitViolations: null,
      wsWaitSeconds: null,
      wsTimeAdvanced: null,
      wsHeartbeatTickExecuted: false,
      wsHeartbeatNoPong: false,
      wsLatencyRecorded: false,
      wsHeartbeatPinged: 0,
      wsHeartbeatTerminated: 0,
      wsHeartbeatSessions: null,
      wsAuthAttempted: false,
      wsAuthSuccess: false,
      wsMultiConnectionCount: null,
      wsLogoutTriggered: false,
      wsReconnectTriggered: false,
      wsSessionEstablished: false,
      wsSessionManager: null,
      wsAuthTimeoutTriggered: false,
      wsSessionsClosed: false,
      wsNewSessionEstablished: false,
    } as BDDWorldState;
    this._state = initial as BDDWorldState;
  }

  get state(): BDDWorldState {
    return this._state;
  }

  set state(next: BDDWorldState) {
    Object.assign(this._state, next);
  }

  getActiveWorker(): { readonly matchmaking: import('../../apps/worker/src/infra/interfaces.js').IMatchmakingQueue; readonly duelCreator: import('../../apps/worker/src/duels/creator.js').DuelCreator } {
    if (!this.state.worker) {
      throw new Error('BDD worker not booted — run Before hook first');
    }
    return { matchmaking: this.state.worker.matchmaking, duelCreator: this.state.worker.duelCreator };
  }

  get queue(): import('../../apps/worker/src/infra/interfaces.js').IMatchmakingQueue {
    const w = this.state.worker;
    if (!w) throw new Error('BDD worker not booted — run Before hook first');
    return w.matchmaking;
  }

  get duelCreatorInstance(): import('../../apps/worker/src/duels/creator.js').DuelCreator {
    const w = this.state.worker;
    if (!w) throw new Error('BDD worker not booted — run Before hook first');
    return w.duelCreator;
  }

  // ══════════════════════════════════════════════════════════════════
  // Lifecycle helpers
  // ══════════════════════════════════════════════════════════════════

  createDuel(player1: string, player2: string, gameType: number, tierId: number, entryAmount: bigint, status?: DuelLifecycleStatus) {
    if (this._state.duel) {
      this._state.duel.player1 = player1;
      this._state.duel.player2 = player2;
      this._state.duel.gameType = gameType;
      this._state.duel.tierId = tierId;
      this._state.duel.entryAmount = entryAmount;
    } else {
      this._state.duel = {
        duelId: `DUEL-${String(++duelIdCounter).padStart(6, '0')}`,
        player1, player2, gameType, tierId, entryAmount,
        status: status ?? 'WAITING' as DuelLifecycleStatus,
        previousStatus: null,
      };
    }
  }

  transitionDuel(from: DuelLifecycleStatus, to: DuelLifecycleStatus): DuelLifecycleStatus {
    const allowed: Record<DuelLifecycleStatus, DuelLifecycleStatus[]> = {
      'WAITING': ['MATCHED', 'CANCELLED'],
      'MATCHED': ['ACTIVE', 'CANCELLED'],
      'ACTIVE': ['RESOLVED'],
      'CANCELLED': ['RESOLVED'],
      'RESOLVED': [],
    };
    const valid = allowed[from]?.includes(to);
    if (!valid) throw new Error(`InvalidTransitionError: ${from} -> ${to} is not allowed`);
    if (this._state.duel) {
      this._state.duel.previousStatus = this._state.duel.status;
      this._state.duel.status = to;
    }
    return to;
  }

  recordSagaError(error: string) { this._state.saga.errors.push(error); }
  recordCompensation(step: string) { this._state.saga.compensation.push(step); }
  recordVRFSeed(seed: bigint, requestId: string) { this._state.vrf.seed = seed; this._state.vrf.requestId = requestId; }
  markVRFProcessed() { this._state.vrf.processed = true; }
  recordWSNotification(type: string, payload: Record<string, unknown>) { this._state.notifications.push({ type, payload }); }
  hasWSNotification(type: string): boolean { return this._state.notifications.some((n) => n.type === type); }
  getWSNotification(type: string): Record<string, unknown> | undefined { return this._state.notifications.find((n) => n.type === type)?.payload; }
  recordChainEvent(name: string, data: Record<string, unknown>) { this._state.chainEvents.push({ name, data }); }
  hasChainEvent(name: string): boolean { return this._state.chainEvents.some((e) => e.name === name); }
  setInDuel(locked: boolean, source: 'on-chain' | 'redis' | 'recovery' | null) { this._state.inDuelState = { ...this._state.inDuelState, locked, source }; }
  setRedisKey(key: string, value: string) { this._state.redisKeys.set(key, value); }
  getRedisKey(key: string): string | undefined { return this._state.redisKeys.get(key); }

  getChessManager(): import('../../apps/worker/src/chess/game-manager.js').ChessGameManager {
    if (!this.state.chessManager) throw new Error('Chess game manager not initialized');
    return this.state.chessManager;
  }

  recordChessGameResult(result: import('../../apps/worker/src/chess/types.js').ChessGameResult) {
    this._state.chessGameResult = result;
  }
}
