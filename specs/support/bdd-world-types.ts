/**
 * BDD World — Type definitions.
 *
 * Consolidated from bdd-world-model.ts to stay under GGA 400-line cap.
 * Contains all interfaces, enums, and type aliases used by BDDWorldState.
 * Re-exported by bdd-world-model.ts for backward compatibility.
 */

import type { TimingAnalysis } from '@cryptoduels/shared/types/anticheat';
import type { ChessGameManager } from '../../apps/worker/src/chess/game-manager.js';
import type { ChessGameResult } from '../../apps/worker/src/chess/types.js';
import type { TypedEventBus } from '../../apps/worker/src/infra/event-bus.js';
import type { MatchResult } from '../../apps/worker/src/infra/interfaces.js';
import type {
  BDDPlayer,
  BDDWorker,
  TestableDeliveryManager,
  TestableDuelState,
  TestableSessionManager,
} from '../../apps/worker/tests/bdd-helpers.js';
import type { BDDScenarioInterface } from '../../apps/worker/tests/bdd-scenario.js';
import type { MatchEventLog } from '../step-definitions/shared/types.js';

// ── Duel lifecycle status ──────────────────────────────────────────

export const DuelLifecycleStatus = {
  WAITING: 'WAITING',
  MATCHED: 'MATCHED',
  ACTIVE: 'ACTIVE',
  RESOLVED: 'RESOLVED',
  CANCELLED: 'CANCELLED',
  // Mirrors bdd-world-model.ts: production can expire a duel (ADR-0021).
  EXPIRED: 'EXPIRED',
} as const;

export type DuelLifecycleStatus = (typeof DuelLifecycleStatus)[keyof typeof DuelLifecycleStatus];

// ── Extended saga state ───────────────────────────────────────────

export interface BDDSagaState {
  started: boolean;
  compensated: boolean | null;
  completed: boolean;
  failed: boolean;
  compensation: string[];
  errors: string[];
  retries: number;
  maxRetries: number;
}

// ── Detailed duel state (lifecycle) ───────────────────────────────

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

export interface BDDInDuelState {
  locked: boolean;
  source: 'on-chain' | 'redis' | 'recovery' | null;
  releaseReason: string | null;
  emergencyRelease: boolean;
  syncDiscrepancy: boolean;
}

// ── Combined world state ───────────────────────────────────────────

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

  // ── Capa 1 same-process services ─────────────────────────────────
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
  /** Congestion detection: tier that triggered congestion (C4). */
  congestionDetected: string | null;

  // ── Matchmaking BDD fields ──────────────────────────────────
  /** History of matches produced by tryMatch. */
  matchHistory: Array<{
    player1: string;
    player2: string;
    tierId: number;
    gameType: number;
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

  // ── Auth SIWE fields ──────────────────────────────────────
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
  /** WS context for session/heartbeat scenarios. */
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
  /** Bus event subscribers — set by BDD hooks to capture emit() calls. */
  _busListeners?: Array<() => void>;
  /** Raw reference to the FakeSocket being closed (session replacement). */
  wsClosingSocket: { closeCode: number } | null;

  // ── Pub/Sub broadcast fields ────────────────────────────────────
  pubsubBroadcastSent: boolean;
  pubsubBroadcastChannel: string;
  pubsubBroadcastType: string;
  pubsubBroadcastCaptures: unknown;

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

  /** Step-internal data — BDD step definitions attach state for inter-step sharing. */
  [key: string]: unknown;
}
