/**
 * BDD World — Type definitions.
 *
 * Extracted from bdd-world-model.ts to stay under GGA 400-line cap.
 * Contains all interfaces, enums, and type aliases used by BDDWorldState.
 */

// TimingAnalysis — shared package path mapping not available in specs/tsconfig scope, resolves at runtime via bundler.
// @ts-expect-error — module resolution mismatch (specs/tsconfig uses "node", runtime bundler uses "bundler")
import type { TimingAnalysis } from '@cryptoduels/shared/src/types/anticheat';
import type { ChessGameManager } from '../../apps/worker/src/chess/game-manager.js';
import type { ChessGameResult } from '../../apps/worker/src/chess/types.js';
import type { DuelCreator } from '../../apps/worker/src/duels/creator.js';
import type { IMatchmakingQueue } from '../../apps/worker/src/infra/interfaces.js';
import type { BDDPlayer } from '../../apps/worker/tests/bdd-helpers.js';
import type { MatchEventLog } from '../step-definitions/shared/types.js';

// MatchResult is in interfaces.ts — avoid circular spec imports at the type level.
type MatchResult = unknown;

// ── Duel lifecycle status ──────────────────────────────────────────

export const DuelLifecycleStatus = {
  WAITING: 'WAITING',
  MATCHED: 'MATCHED',
  ACTIVE: 'ACTIVE',
  RESOLVED: 'RESOLVED',
  CANCELLED: 'CANCELLED',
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
  player1: BDDPlayer | null;
  player2: BDDPlayer | null;
  playerBalance: bigint;
  match: MatchResult | null;
  tier: number;
  gameType: number | undefined;
  saga: BDDSagaState;
  wsMessages: Array<{ type: string; payload: Record<string, unknown> }>;
  onChainEvents: Array<{ type: string; txHash: string }>;
  duelState: { status: string; id: string } | null;
  inQueue: boolean;
  inDuel: boolean;
  queueEmpty: boolean;
  lastErrorCode: string | null;
  removeResult: boolean | null;
  eventLog: MatchEventLog;
  worker: {
    readonly matchmaking: IMatchmakingQueue;
    readonly duelCreator: DuelCreator;
    readonly cleanup: () => Promise<void>;
  } | null;

  // ── Lifecycle fields (02-duel-lifecycle) ───────────────────────
  duel: BDDDetailedDuelState | null;
  vrf: BDDVRFState;
  cancellation: BDDCancellationState;
  inDuelState: BDDInDuelState;
  notifications: Array<{ type: string; payload: Record<string, unknown> }>;
  chainEvents: Array<{ name: string; data: Record<string, unknown> }>;
  redisKeys: Map<string, string>;
  replayCount: number;

  // ── C4 / C5 matchmaking extensions ─────────────────────────
  redisBackend: 'in-memory' | 'redis';
  timeoutState: { address: string; active: boolean; timeoutMs: number } | null;
  stalePlayers: string[];
  pendingTimeoutCount: number;

  // ── Matchmaking BDD fields ──────────────────────────────────
  matchHistory: Array<{
    player1: string;
    player2: string;
    tierId: number;
    gameType: number;
    crossTier: boolean;
  }>;
  graceState: { address: string | null; disconnected: boolean; expired: boolean };
  fakeTimersInstalled: boolean;
  wsBackoff: {
    attempt: number;
    baseDelayMs: number;
    maxDelayMs: number;
    lastDelayMs: number | null;
  } | null;
  redisWorker: {
    readonly matchmaking: import('../../apps/worker/src/matchmaking/redis-queue.js').RedisMatchmakingQueue;
    readonly duelCreator: import('../../apps/worker/src/duels/creator.js').DuelCreator;
    readonly cleanup: () => Promise<void>;
  } | null;

  // ── Auth SIWE fields ─────────────────────────────────────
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

  // ── Prize distribution fields ───────────────────────────────────
  prizeCalc: { pot: bigint; fee: bigint; prize: bigint } | null;
  drawRefund: { p1Refund: bigint; p2Refund: bigint; fee: bigint } | null;
  feeSplit: {
    ron: bigint;
    treasury: bigint;
    ops: bigint;
    fee: bigint;
    feeReceiverRON?: bigint;
    feeReceiverTreasury?: bigint;
    feeReceiverOps?: bigint;
  } | null;
  _feeBpsOverride?: number;
  invariantResults: Array<{
    name: string;
    pot: bigint;
    fee: bigint;
    prize: bigint;
    passes: boolean;
  }> | null;

  // ── Chess game resolution fields ──────────────────────────────────
  chessManager: ChessGameManager | null;
  chessGameState: {
    duelId: bigint | null;
    whiteAddress: `0x${string}` | null;
    blackAddress: `0x${string}` | null;
    status: string | null;
    whiteTimeMs: number;
    blackTimeMs: number;
    moveCount: number;
  };
  chessGameResult: ChessGameResult | null;
  chessMoveResult: { success: boolean; error?: string; fen?: string; turn?: 'w' | 'b' } | null;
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

  // ── WS protocol message fields ────────────────────────────────
  wsLastSentMessage: {
    type: string;
    payload?: Record<string, unknown>;
    requestId?: string;
    v?: number;
  } | null;
  wsLastServerMessage: {
    type: string;
    payload?: Record<string, unknown>;
    correlationId?: string;
  } | null;
  wsValidationResult: { valid: boolean; error?: string; parsed?: Record<string, unknown> } | null;
  wsCloseCode: number | null;
  wsValidationError: string | null;
  wsCorrelationIdHistory: Map<string, string>;
  wsUsedRequestIds: Set<string> | null;

  // ── WS rate limiting fields ──────────────────────────────────
  wsRateLimitResult: { accepted: number; rejected: number; total: number } | null;
  wsRateLimitViolations: number | null;
  wsWaitSeconds: number | null;
  /** Bus event subscribers — set by BDD hooks to capture emit() calls. */
  _busListeners?: Array<() => void>;

  // ── WS heartbeat fields ──────────────────────────────────────
  wsTimeAdvanced: number | null;
  wsHeartbeatTickExecuted: boolean;
  wsHeartbeatNoPong: boolean;
  wsLatencyRecorded: boolean;
  wsHeartbeatPinged: number;
  wsHeartbeatTerminated: number;
  wsHeartbeatSessions: {
    values(): IterableIterator<unknown>;
    get(addr: string): unknown;
    remove(addr: string): void;
  } | null;

  // ── WS session fields ────────────────────────────────────────
  /* Raw reference to the FakeSocket being closed in WS sessions,
   * used as a fallback when the session manager has already removed it. */
  wsClosingSocket: { closeCode: number } | null;
  wsAuthAttempted: boolean;
  wsAuthSuccess: boolean;
  wsMultiConnectionCount: number | null;
  wsLogoutTriggered: boolean;
  wsReconnectTriggered: boolean;
  wsSessionEstablished: boolean;
  wsSessionManager: {
    onlineCount: number;
    closeAll(code: number, reason: string): void;
    get(addr: string): unknown;
  } | null;
  wsAuthTimeoutTriggered: boolean;
  wsSessionsClosed: boolean;
  wsNewSessionEstablished: boolean;

  /** Step-internal data — BDD step definitions attach state for inter-step sharing. */
  [key: string]: unknown;
}
