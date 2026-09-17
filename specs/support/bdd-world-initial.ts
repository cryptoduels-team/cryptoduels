/**
 * BDD World — Initial state factory.
 *
 * Extracted from bdd-world-model.ts to stay under GGA 400-line cap.
 * Provides the canonical initial state object used by both the
 * BDDWorld constructor and the Cucumber Before hook.
 */

import type { BDDWorldState } from './bdd-world-types.js';

/**
 * Duel ID counter — generates unique IDs for lifecycle duels.
 * Lives here so it is scoped to initial state creation.
 */
let duelIdCounter = 0;

/**
 * Create a fresh initial state for a new BDD scenario.
 *
 * Returns a complete BDDWorldState with all fields initialized
 * to their default values. This function is called:
 * - In the BDDWorld constructor (on world creation)
 * - In the Cucumber Before hook (between-scenario reset)
 *
 * Using a factory function ensures both paths produce identical
 * initial state, preventing divergence.
 */
export function createInitialState(): BDDWorldState {
  return {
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
    eventLog: {
      handlerCalled: 0,
      notifiedPlayers: false,
      emitWSEvent: false,
      checkpoint: 0n,
    },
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
    _feeBpsOverride: undefined,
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
    // ── WS heartbeat fields ──────────────────────────────────────
    wsTimeAdvanced: null,
    wsHeartbeatTickExecuted: false,
    wsHeartbeatNoPong: false,
    wsLatencyRecorded: false,
    wsHeartbeatPinged: 0,
    wsHeartbeatTerminated: 0,
    wsHeartbeatSessions: null,
    // ── WS session fields ────────────────────────────────────────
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
    // ── Pub/Sub broadcast fields ────────────────────────────────
    pubsubBroadcastSent: false,
    pubsubBroadcastChannel: '',
    pubsubBroadcastType: '',
    pubsubBroadcastCaptures: [],
    // ── Monitoring / reliability fields ──────────────────────────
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
}

/**
 * Generate a unique duel ID (used by lifecycle step defs).
 */
export function generateDuelId(): string {
  return `DUEL-${String(++duelIdCounter).padStart(6, '0')}`;
}
