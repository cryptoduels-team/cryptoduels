/**
 * Typed BDD World with extended state model.
 *
 * Extends the original BDDWorld with all fields required by the
 * reusable step definitions across every domain, including the
 * duel lifecycle model (saga extended, state machine, VRF, cancellation,
 * inDuel, notifications, events, redisKeys, replayCount).
 *
 * The existing shared fields (player1, player2, playerBalance, match,
 * saga.started/compensated, wsMessages, onChainEvents, duelState,
 * inQueue, inDuel, queueEmpty, eventLog, worker) remain fully
 * compatible with existing step defs and auth-wallet fixtures.
 */

import type { TimingAnalysis } from '@cryptoduels/shared/src/types/anticheat.js';
import type { IWorldOptions } from '@cucumber/cucumber';
import { World } from '@cucumber/cucumber';
import type { ChessGameManager } from '../../apps/worker/src/chess/game-manager.js';
import type { ChessGameResult } from '../../apps/worker/src/chess/types.js';
import type { DuelCreator } from '../../apps/worker/src/duels/creator.js';
import type { TypedEventBus } from '../../apps/worker/src/infra/event-bus.js';
import type { IMatchmakingQueue, MatchResult } from '../../apps/worker/src/infra/interfaces.js';
import type {
  BDDPlayer,
  BDDWorker,
  TestableDeliveryManager,
  TestableDuelState,
  TestableSessionManager,
} from '../../apps/worker/tests/bdd-helpers.js';
import { bootBDDWorker } from '../../apps/worker/tests/bdd-helpers.js';
import type { BDDScenarioInterface } from '../../apps/worker/tests/bdd-scenario.js';
import { BDDScenario } from '../../apps/worker/tests/bdd-scenario.js';
import type { MatchEventLog } from '../step-definitions/shared/types.js';

// ── Duel lifecycle status ──────────────────────────────────────────
//
// Extends the on-chain states (ACTIVE, RESOLVED, CANCELLED) with
// pre-chain states (WAITING, MATCHED) used by the saga workflow.

export const DuelLifecycleStatus = {
  WAITING: 'WAITING',
  MATCHED: 'MATCHED',
  ACTIVE: 'ACTIVE',
  RESOLVED: 'RESOLVED',
  CANCELLED: 'CANCELLED',
} as const;

export type DuelLifecycleStatus = (typeof DuelLifecycleStatus)[keyof typeof DuelLifecycleStatus];

// ── Extended saga state ───────────────────────────────────────────
//
// The existing BDDSagaState {started, compensated} is preserved for
// compatibility with auth-wallet and duel-matching step defs.
// Extended fields go alongside them so they share one saga object.

export interface BDDSagaState {
  started: boolean;
  compensated: boolean | null;
  // Extended lifecycle fields (used by 02-duel-lifecycle steps)
  completed: boolean;
  failed: boolean;
  compensation: string[];
  errors: string[];
  retries: number;
  maxRetries: number;
}

// ── Detailed duel state (lifecycle) ───────────────────────────────
//
// Separate from the existing duelState {status, id} which is used by
// duel-matching and saga step defs. The lifecycle model needs
// player, gameType, tier, entryAmount, and previousStatus tracking.
// Both coexist: duelState for simple shared steps, duel for lifecycle.
// This avoids breaking the shared/when-the-saga-creates-a-duel.ts
// which sets this.state.duelState = { status, id }.

export interface BDDDetailedDuelState {
  duelId: string;
  player1: string;
  player2: string;
  gameType: number;
  tierId: number;
  entryAmount: bigint;
  status: DuelLifecycleStatus;
  previousStatus: DuelLifecycleStatus | null;
}

// ── VRF state ──────────────────────────────────────────────────────

export interface BDDVRFState {
  seed: bigint | null;
  requestId: string | null;
  processed: boolean;
  isDuplicate: boolean;
  lateCallback: boolean;
  rpcFailureCount: number;
  pending: boolean;
  timeoutMs: number;
  timedOut: boolean;
  mappingStored: boolean;
}

// ── Cancellation state ─────────────────────────────────────────────

export interface BDDCancellationState {
  reason: string | null;
  refundAmount: bigint | null;
  mutual: boolean;
  unilateral: boolean;
  maxRetriesExhausted: boolean;
}

// ── inDuel extended state ──────────────────────────────────────────
//
// Replaces the boolean inDuel shared field with a structured
// representation. The existing inQueue/inDuel/queueEmpty booleans
// remain for compatibility with auth-wallet steps that read them.

export interface BDDInDuelState {
  locked: boolean;
  source: 'on-chain' | 'redis' | 'recovery' | null;
  releaseReason: string | null;
  emergencyRelease: boolean;
  syncDiscrepancy: boolean;
}

// ── Combined world state ───────────────────────────────────────────
//
// All existing shared fields are preserved + lifecycle additions.

export interface BDDWorldState {
  // ── Shared fields (auth-wallet, duel-matching, saga) ──────────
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
  /** Current gameType for queue operations (undefined = instant bucket). */
  gameType: number | undefined;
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
  /** Whether the player is currently in a duel. */
  inDuel: boolean;
  /** Queue global state — avoids async worker calls in Then steps. */
  queueEmpty: boolean;
  /** Last addPlayer result error code (for duplicate-join / inDuel gate tests). */
  lastErrorCode: string | null;
  /** Whether removePlayer returned true. */
  removeResult: boolean | null;
  /** Event processing log for assertions. */
  eventLog: MatchEventLog;
  /** The BDD worker instance (queued or null). */
  worker: BDDWorker | null;

  // ── Capa 1 same-process services (B1) ────────────────────────────
  /** Convenience access to Capa 1 testable services for lifecycle scenarios. */
  testCapa1: {
    duelState: TestableDuelState | null;
    bus: TypedEventBus | null;
    sessionManager: TestableSessionManager | null;
    deliveryManager: TestableDeliveryManager | null;
  } | null;
  /** Domain-level facade for BDD step definitions. */
  scenario: BDDScenarioInterface | null;

  // ── Lifecycle fields (02-duel-lifecycle) ───────────────────────
  /** Detailed duel state for lifecycle scenarios. */
  duel: BDDDetailedDuelState | null;
  /** VRF seed and callback tracking. */
  vrf: BDDVRFState;
  /** Cancellation state for manual cancels. */
  cancellation: BDDCancellationState;
  /** Structured inDuel state (replaces boolean for lifecycle). */
  inDuelState: BDDInDuelState;
  /** WS notifications for lifecycle assertions. */
  notifications: Array<{ type: string; payload: Record<string, unknown> }>;
  /** On-chain event log for lifecycle assertions. */
  chainEvents: Array<{ name: string; data: Record<string, unknown> }>;
  /** Redis key store for lifecycle scenarios. */
  redisKeys: Map<string, string>;
  /** Worker replay count after restart/recovery. */
  replayCount: number;
  // ── C4 / C5 matchmaking extensions ─────────────────────────
  /** Which backend is active: in-memory (default) or Redis. */
  redisBackend: 'in-memory' | 'redis';
  /** Timeout state for C5 scenarios (single active timer). */
  timeoutState: { address: string; active: boolean; timeoutMs: number } | null;
  /** Players removed by expireStaleQueueEntries (C5). */
  stalePlayers: string[];
  /** Count of pending timeouts (C5 inspection). */
  pendingTimeoutCount: number;
  // ── Matchmaking BDD fields (bdd-connect-matchmaking) ─────────────
  /** History of matches produced by tryMatch / tryMatchTiered. */
  matchHistory: Array<{
    player1: string;
    player2: string;
    tierId: number;
    gameType: number;
    crossTier: boolean;
  }>;
  /** Grace period state for reconnect scenarios. */
  graceState: { address: string | null; disconnected: boolean; expired: boolean };
  /** Fake timers installed (vi.useFakeTimers). */
  fakeTimersInstalled: boolean;
  /** WS reconnect backoff state for decorrelated jitter scenarios. */
  wsBackoff: {
    attempt: number;
    baseDelayMs: number;
    maxDelayMs: number;
    lastDelayMs: number | null;
  } | null;
  /** Redis-backed worker (for @redis tag scenarios). */
  redisWorker: {
    readonly matchmaking: import('../../apps/worker/src/matchmaking/redis-queue.js').RedisMatchmakingQueue;
    readonly duelCreator: import('../../apps/worker/src/duels/creator.js').DuelCreator;
    readonly cleanup: () => Promise<void>;
  } | null;
  /** Congestion detection: tier that triggered congestion (C4). */
  congestionDetected: string | null;
  // ── Auth SIWE fields (bdd-connect-auth-siwe) ─────────────────────
  authResult: { success: boolean; address?: `0x${string}` } | undefined;
  verifierMessage: string | undefined;
  verifierSignature: string | undefined;
  verifierNonce: string | undefined;
  verifierChainId: number | undefined;
  nonceGenerated: string | undefined;
  nonceConsumedValue: string | null;
  bddAuthHelper:
    | {
        nonceManager: {
          generate(): Promise<string>;
          consume(nonce: string): Promise<string | null>;
        };
        verifier: {
          verify(
            msg: string,
            sig: string,
            nonce: string,
          ): Promise<{ success: boolean; address?: `0x${string}` }>;
          __injectMocks(overrides: {
            parseFn?: (...args: unknown[]) => unknown;
            verifyFn?: (...args: unknown[]) => Promise<boolean>;
          }): void;
        };
        redis: { [k: string]: unknown };
      }
    | undefined;

  // ── Prize distribution fields (game-resolution) ───────────────────
  /** Calculated prize split for a single resolution. */
  prizeCalc: { pot: bigint; fee: bigint; prize: bigint } | null;
  /** Draw refund state (skill game draw: both players refunded, 0 fee). */
  drawRefund: { p1Refund: bigint; p2Refund: bigint; fee: bigint } | null;
  /** Fee distribution split: RON / Treasury / Ops + remainder handling + receiver addresses. */
  feeSplit: {
    ron: bigint;
    treasury: bigint;
    ops: bigint;
    fee: bigint;
    feeReceiverRON?: bigint;
    feeReceiverTreasury?: bigint;
    feeReceiverOps?: bigint;
  } | null;
  /** Override feeBps for pool-impar / pool-grande scenarios. */
  _feeBpsOverride?: number;
  /** Invariant check results: one entry per tier with pass/fail. */
  invariantResults: Array<{
    name: string;
    pot: bigint;
    fee: bigint;
    prize: bigint;
    passes: boolean;
  }> | null;

  // ── Chess game resolution fields ──────────────────────────────────
  /** Server-authoritative chess game manager (per-scenario). */
  chessManager: ChessGameManager | null;
  /** Active game state for the current chess scenario. */
  chessGameState: {
    duelId: bigint | null;
    whiteAddress: `0x${string}` | null;
    blackAddress: `0x${string}` | null;
    status: string | null;
    whiteTimeMs: number;
    blackTimeMs: number;
    moveCount: number;
  };
  /** Result of the last checkGameEnd call or null. */
  chessGameResult: ChessGameResult | null;
  /** Outcome of applying a single move (success | error). */
  chessMoveResult: { success: boolean; error?: string; fen?: string; turn?: 'w' | 'b' } | null;
  /** Anti-cheat timing analysis for the current game. */
  timingAnalysis: TimingAnalysis | null;

  // ── Pong game resolution fields ──────────────────────────────────
  pong: {
    manager: unknown | null;
    state: unknown | null;
    mockWs1: unknown;
    mockWs2: unknown;
    endHandlerCalls: unknown[];
    duelId: bigint;
    _replayLog: unknown;
    _replayHash: string | null;
  } | null;
  /** Sequence counter for Pong paddle inputs. */
  pongPaddleSeqCounter: number;

  // ── WS protocol message fields (ws-protocol-messages) ────────────
  /** Last message sent by the player (raw JSON object). */
  wsLastSentMessage: {
    type: string;
    payload?: Record<string, unknown>;
    requestId?: string;
    v?: number;
  } | null;
  /** Last message sent by the server (raw JSON object). */
  wsLastServerMessage: {
    type: string;
    payload?: Record<string, unknown>;
    correlationId?: string;
  } | null;
  /** Result of Zod schema validation for the last sent message. */
  wsValidationResult: { valid: boolean; error?: string; parsed?: Record<string, unknown> } | null;
  /** Close code if the connection was closed. */
  wsCloseCode: number | null;
  /** Close code for the previous/evicted connection (session replacement). */
  wsPrevCloseCode: number | null;
  /** Validation error message from the last validation attempt. */
  wsValidationError: string | null;
  /** Track correlationId dedup for duplicate detection. */
  wsCorrelationIdHistory: Map<string, string>;
  /** Track used requestId values for dupe detection (duel:choose dedup). */
  wsUsedRequestIds: Set<string>;
  /** WS rate limit state (accepted/rejected counts). */
  wsRateLimitResult: { accepted: number; rejected: number; total: number } | null;
  /** WS rate limit violation count. */
  wsRateLimitViolations: number | null;
  /** WS wait seconds for rate limit scenarios. */
  wsWaitSeconds: number | null;
  /** Bus event subscribers — set by BDD hooks to capture emit() calls. */
  _busListeners?: Array<() => void>;
  wsContext?: {
    ws: {
      messagesSent: Array<{ type: string; payload?: Record<string, unknown> }>;
      sentRaw: string[];
      close: (code?: number, reason?: string) => void;
      ping: (data?: string | Buffer) => void;
      readyState: number;
      address?: string;
      send: (data: string | Buffer, options?: Record<string, unknown>) => void;
      on: (...args: unknown[]) => void;
      removeAllListeners: (...args: unknown[]) => void;
    };
    deps: unknown;
    lastError: string | null;
  };

  /** Step-internal data — BDD step definitions attach state for inter-step sharing. */
  // ── Monitoring / reliability fields ──────────────────────────────────
  healthServer: unknown;
  healthServerPort: number;
  balanceMonitor: unknown;
  balanceMonitorTier: string | null;
  balanceMonitorCommittedTier: string | null;
  balanceMonitorConsecutiveAgree: number;
  balanceMonitorLastObservedTier: string | null;
  balanceMonitorMatchmakingPaused: boolean;
  balanceMonitorOnTierChange: ((newTier: string, prevTier: string) => void) | null;
  balanceMonitorRpcFailed: boolean;
  circuitBreaker: unknown;
  circuitBreakerState: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  retryConfig: { maxRetries?: number; baseDelayMs?: number; maxDelayMs?: number } | null;
  retryAttempts: number;
  duelReaper: unknown;
  duelReaperConfig: unknown;
  gracefulShutdownState: {
    isShuttingDown: boolean;
    signal: string | null;
    draining: boolean;
  } | null;
  sagaCircuitBreaker: unknown;

  [key: string]: unknown;
}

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
      saga: {
        started: false,
        compensated: null,
        completed: false,
        failed: false,
        compensation: [],
        errors: [],
        retries: 0,
        maxRetries: 3,
      },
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
      testCapa1: null,
      scenario: null,
      duel: null,
      vrf: {
        seed: null,
        requestId: null,
        processed: false,
        isDuplicate: false,
        lateCallback: false,
        rpcFailureCount: 0,
        pending: false,
        timeoutMs: 0,
        timedOut: false,
        mappingStored: false,
      },
      cancellation: {
        reason: null,
        refundAmount: null,
        mutual: false,
        unilateral: false,
        maxRetriesExhausted: false,
      },
      inDuelState: {
        locked: false,
        source: null,
        releaseReason: null,
        emergencyRelease: false,
        syncDiscrepancy: false,
      },
      notifications: [],
      chainEvents: [],
      redisKeys: new Map(),
      replayCount: 0,
      // ── C4 / C5 matchmaking extensions ─────────────────────────
      redisBackend: 'in-memory',
      timeoutState: null,
      stalePlayers: [],
      pendingTimeoutCount: 0,
      // ── Matchmaking BDD fields ──────────────────────────────────
      matchHistory: [],
      graceState: { address: null, disconnected: false, expired: false },
      fakeTimersInstalled: false,
      wsBackoff: null,
      redisWorker: null,
      // ── Congestion detection ───────────────────────────────────
      congestionDetected: null,
      // ── Auth SIWE fields ──────────────────────────────────────
      authResult: undefined,
      verifierMessage: undefined,
      verifierSignature: undefined,
      verifierNonce: undefined,
      verifierChainId: undefined,
      nonceGenerated: undefined,
      nonceConsumedValue: null,
      bddAuthHelper: undefined,
      // ── Prize distribution (game-resolution) ────────────────────
      prizeCalc: null,
      drawRefund: null,
      feeSplit: null,
      invariantResults: null,
      // ── Chess game resolution ─────────────────────────────────
      chessManager: null,
      chessGameState: {
        duelId: null,
        whiteAddress: null,
        blackAddress: null,
        status: null,
        whiteTimeMs: 0,
        blackTimeMs: 0,
        moveCount: 0,
      },
      chessGameResult: null,
      chessMoveResult: null,
      timingAnalysis: null,
      // ── Pong game resolution ────────────────────────────────────
      pong: null,
      pongPaddleSeqCounter: 0,
      // ── WS protocol message fields ─────────────────────────────
      wsLastSentMessage: null,
      wsLastServerMessage: null,
      wsValidationResult: null,
      wsCloseCode: null,
      wsPrevCloseCode: null,
      wsValidationError: null,
      wsCorrelationIdHistory: new Map(),
      wsUsedRequestIds: new Set(),
      wsClosingSocket: null,
      wsRateLimitResult: null,
      wsRateLimitViolations: null,
      wsWaitSeconds: null,
      wsContext: undefined,
      // ── Pub/Sub broadcast fields ────────────────────────────────
      pubsubBroadcastSent: false,
      pubsubBroadcastChannel: '',
      pubsubBroadcastType: '',
      pubsubBroadcastCaptures: [],
      // ── Monitoring / reliability fields ──────────────────────────────────
      healthServer: null,
      healthServerPort: 0,
      balanceMonitor: null,
      balanceMonitorTier: null,
      balanceMonitorCommittedTier: null,
      balanceMonitorConsecutiveAgree: 0,
      balanceMonitorLastObservedTier: null,
      balanceMonitorMatchmakingPaused: false,
      balanceMonitorOnTierChange: null,
      balanceMonitorRpcFailed: false,
      circuitBreaker: null,
      circuitBreakerState: 'CLOSED',
      retryConfig: null,
      retryAttempts: 0,
      duelReaper: null,
      duelReaperConfig: null,
      gracefulShutdownState: null,
      sagaCircuitBreaker: null,
    };
    this._state = initial as BDDWorldState;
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
    const duelId = `DUEL-${String(++duelIdCounter).padStart(6, '0')}`;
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
        duelId: `DUEL-${String(++duelIdCounter).padStart(6, '0')}`,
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
      [DuelLifecycleStatus.ACTIVE]: [DuelLifecycleStatus.RESOLVED],
      [DuelLifecycleStatus.CANCELLED]: [DuelLifecycleStatus.RESOLVED],
      [DuelLifecycleStatus.RESOLVED]: [],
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
    this._state.chessGameResult = result;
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
