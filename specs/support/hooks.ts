/**
 * Cucumber hooks — set world constructor, scenario lifecycle.
 *
 * Before (tags @bdd, @c1..@c6): resets state, boots the BDD worker.
 * Before (tags @auth-siwe): boots the auth SIWE helper with real NonceManager.
 * Before (tags @redis): boots RedisMatchmakingQueue with BDD mock Redis.
 * Before (tags @fake-timers): installs vi.useFakeTimers() for timeout scenarios.
 * After  (same tags): best-effort cleanup with 30s timeout.
 */

import { After, Before, setWorldConstructor } from '@cucumber/cucumber';
import { BDDScenario } from '../../apps/worker/tests/bdd-scenario.js';
import { resetEventCounter } from '../step-definitions/shared/when-event-arrives-from-chain.js';
import { getAuthState, resetAuthState } from './bdd-auth-state.js';
import { BDDWorld } from './bdd-world-model.js';

setWorldConstructor(BDDWorld);

/**
 * Domain events emitted by EventProcessor → bus.emit().
 * Captured in BDD scenarios so Then steps can assert wsMessages.
 */
const DOMAIN_EVENTS = [
  'DuelCreated',
  'DuelResolved',
  'DuelCancelled',
  'BalanceChanged',
  'PlayerMatched',
  'MatchmakingUpdated',
  'PlayerConnectionChanged',
  'ChessGameEnded',
  'PongGameEnded',
  'CompensationEscalation',
  'VrfTimeout',
] as const;

/**
 * Attach bus listeners that push every emit() to wsMessages.
 * Returns unsubscribe functions to call during cleanup or
 * at the end of a Given/When/Then step.
 * Uses world.state.wsMessages at emission time (not at closure time)
 * to handle Object.assign resets between hooks and steps.
 */
function attachBusListeners(world: BDDWorld): Array<() => void> {
  const bus = world.state.testCapa1?.bus;
  if (!bus) return [];

  return DOMAIN_EVENTS.map((event) => {
    // Capture a reference to the current wsMessages array at attach time.
    // If Object.assign swaps the array later, we clear the old one (savedWsRef)
    // in the Before hook, so emissions still go to the right place.
    const currentRef = world.state.wsMessages;
    const unsub = bus.on(
      event as (typeof DOMAIN_EVENTS)[number],
      (payload: Record<string, unknown>) => {
        // Push to the ORIGINAL wsMessages array (the one that was present when the
        // bus listener attached). This is correct because attached in Before hook
        // before any Object.assign reset — the reset clears this array (savedWsRef),
        // and the bus listener pushes to it.
        currentRef.push({
          type: `bus:${event}`,
          payload,
        });
      },
    );
    return unsub;
  });
}

Before(
  {
    tags: '@bdd or @c1 or @c2 or @c3 or @c4 or @c5 or @c6 or @wt or @redis or @fake-timers or @game-resolution',
    timeout: 30_000,
  },
  async function (this: BDDWorld) {
    // Save reference to existing wsMessages — bus listeners may point here
    const savedWsRef = this.state.wsMessages;
    Object.assign(this.state, {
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
      redisWorker: null,
      // ── Auth SIWE fields ──────────────────────────────────────
      authResult: undefined,
      verifierMessage: undefined,
      verifierSignature: undefined,
      verifierNonce: undefined,
      verifierChainId: undefined,
      nonceGenerated: undefined,
      nonceConsumedValue: null,
      bddAuthHelper: undefined,
      // ── Chess game resolution ───────────────────────────────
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
      // ── WS protocol message fields ────────────────────────────
      wsContext: null,
      wsLastSentMessage: null,
      wsLastServerMessage: null,
      wsValidationResult: null,
      wsCloseCode: null,
      wsValidationError: null,
      wsCorrelationIdHistory: new Map(),
      wsUsedRequestIds: null,
      wsClosingSocket: null,
      // ── WS rate limiting fields ──────────────────────────────────
      wsRateLimitResult: null,
      wsRateLimitViolations: null,
      wsWaitSeconds: null,
      // ── Pub/Sub broadcast fields ─────────────────────────────────
      pubsubBroadcastSent: false,
      pubsubBroadcastChannel: '',
      pubsubBroadcastType: '',
      pubsubBroadcastCaptures: [],
      _busListeners: [],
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
    });
    // Clear the old wsMessages array — bus listeners from previous scenario may reference it
    savedWsRef.length = 0;

    resetEventCounter();

    try {
      const bddWorker = await import('../../apps/worker/tests/bdd-helpers.js').then((m) =>
        m.bootBDDWorker(),
      );
      this.state.worker = bddWorker;
      // Reset auth state singleton before vault sync — prevents cross-scenario leakage
      // from previous scenarios (redisBalance, usdcBalance, etc.)
      import('./bdd-auth-state.js').then((m) => m.resetAuthState());
      // Reset vault state for every scenario — prevents cross-scenario contamination
      if (typeof bddWorker.vault?.reset === 'function') {
        bddWorker.vault.reset();
        // Keep default minWithdrawAmount (1 USDC)
        bddWorker.vault.setMinWithdrawAmount(1_000_000n);
      }
      // Wire Capa 1 services into testCapa1 for lifecycle scenarios (B2)
      this.state.testCapa1 = {
        duelState: bddWorker.duelState,
        bus: bddWorker.bus,
        sessionManager: bddWorker.sessionManager,
        deliveryManager: bddWorker.deliveryManager,
      };
      // Wire scenario facade for domain-level step definitions
      this.state.scenario = new BDDScenario(bddWorker, this.state.testCapa1);
      // P2b-1: sync auth state (from bdd-auth-state singleton) into vault for deposit/withdraw/balance BDD tests
      // NOTE: auth state is now freshly reset above — only step definitions should populate it

      // Attach bus listeners — captures all bus.emit() to wsMessages for Then assertions
      const busSubs = attachBusListeners(this);
      this.state._busListeners = busSubs;
    } catch (error) {
      throw new Error(
        `Failed to boot BDD worker: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  },
);

/**
 * Chess game manager setup — initializes ChessGameManager for scenarios with @chess tag.
 * Runs AFTER the main @bdd hook which boots the worker.
 */
Before({ tags: '@chess', timeout: 30_000 }, async function (this: BDDWorld) {
  const { ChessGameManager } = await import('../../apps/worker/src/chess/game-manager.js');
  const onGameEnd = async (
    result: import('../../apps/worker/src/chess/types.js').ChessGameEndPayload,
  ) => {
    this.state.chessGameResult = {
      duelId: result.duelId,
      winner: result.winner,
      reason: result.reason,
      replayLog: result.replayLog,
    } as import('../../apps/worker/src/chess/types.js').ChessGameResult;
  };
  this.state.chessManager = new ChessGameManager(
    { chessTimeLimitMs: 60_000, chessMaxConcurrentGames: 1 },
    onGameEnd,
  );
});

/**
 * Redis matchmaking hook — boots RedisMatchmakingQueue with BDD mock Redis
 * for @redis scenarios.
 * Runs AFTER the main @bdd hook (which boots the in-memory worker).
 * Replaces worker.matchmaking with the Redis-backed implementation.
 */
Before({ tags: '@redis', timeout: 30_000 }, async function (this: BDDWorld) {
  // Create BDD mock Redis instance and flush all keys before each scenario
  const { createBDDMockRedis } = await import('../../apps/worker/tests/bdd-mock-redis.js');
  const mockRedis = createBDDMockRedis();
  await mockRedis.flushall();
  mockRedis.disconnect();

  const { bootBDDRedisWorker }: typeof import('../../apps/worker/tests/bdd-helpers.js') =
    await import('../../apps/worker/tests/bdd-helpers.js');
  this.state.redisWorker = (await bootBDDRedisWorker()) as unknown as {
    readonly matchmaking: import('../../apps/worker/src/matchmaking/redis-queue.js').RedisMatchmakingQueue;
    readonly duelCreator: import('../../apps/worker/src/duels/creator.js').DuelCreator;
    readonly cleanup: () => Promise<void>;
  };
  if (this.state.worker) {
    this.state.worker = {
      ...this.state.worker,
      matchmaking: this.state.redisWorker
        .matchmaking as unknown as (typeof this.state.worker)['matchmaking'],
    };
  }
});

/**
 * Fake timers hook — installs vi.useFakeTimers() for @fake-timers scenarios.
 * Used by timeout and grace period scenarios that need deterministic time control.
 */
Before({ tags: '@fake-timers', timeout: 30_000 }, async function (this: BDDWorld) {
  const { vi } = await import('vitest');
  vi.useFakeTimers({ shouldAdvanceTime: true });
  this.state.fakeTimersInstalled = true;
});

/**
 * Auth SIWE hook — boots real NonceManager + TestableSiweVerifier for @auth-siwe scenarios.
 * Runs AFTER the main @bdd hook (which resets state and boots the worker).
 * Cucumber executes hooks in declaration order for the same lifecycle event.
 */
Before({ tags: '@auth-siwe', timeout: 30_000 }, async () => {
  const { bootBDDAuthHelper }: typeof import('../../apps/worker/tests/bdd-helpers.js') =
    await import('../../apps/worker/tests/bdd-helpers.js');

  resetAuthState();
  const helper = bootBDDAuthHelper();
  const authState = getAuthState();
  authState.bddAuthHelper = helper;
  authState.nonceGenerated = await helper.nonceManager.generate();
  authState.verifierNonce = authState.nonceGenerated;
});

After(
  {
    tags: '@bdd or @c1 or @c2 or @c3 or @c4 or @c5 or @c6 or @wt or @redis or @fake-timers or @chess or @game-resolution',
    timeout: 30_000,
  },
  async function (this: BDDWorld) {
    // ── cleanup: bus listeners ─────────────────────────────────────
    const listeners = this.state._busListeners ?? [];
    for (const unsub of listeners) {
      try {
        unsub();
      } catch {
        /* already removed */
      }
    }
    this.state._busListeners = [];

    const errors: Error[] = [];
    // Each cleanup runs independently — one failure doesn't skip the rest
    try {
      if (this.state.fakeTimersInstalled) {
        const { vi } = await import('vitest');
        vi.useRealTimers();
        this.state.fakeTimersInstalled = false;
      }
    } catch (e) {
      errors.push(e instanceof Error ? e : new Error(String(e)));
    }
    try {
      const { cancelAllQueueTimeouts } = await import(
        '../../apps/worker/src/matchmaking/queue-timeout.js'
      );
      cancelAllQueueTimeouts();
    } catch (e) {
      errors.push(e instanceof Error ? e : new Error(String(e)));
    }
    try {
      if (this.state.worker) {
        await this.state.worker.cleanup();
      }
    } catch (e) {
      errors.push(e instanceof Error ? e : new Error(String(e)));
    }
    // Capa 1 explicit cleanup (B2): session close, delivery reset, bus teardown
    try {
      if (this.state.testCapa1?.sessionManager) {
        this.state.testCapa1.sessionManager.closeAll(1000, 'bdd-after-cleanup');
      }
    } catch (e) {
      errors.push(e instanceof Error ? e : new Error(String(e)));
    }
    try {
      if (this.state.testCapa1?.deliveryManager) {
        this.state.testCapa1.deliveryManager.reset();
      }
    } catch (e) {
      errors.push(e instanceof Error ? e : new Error(String(e)));
    }
    try {
      if (this.state.testCapa1?.bus) {
        this.state.testCapa1.bus.removeAllListeners();
      }
    } catch (e) {
      errors.push(e instanceof Error ? e : new Error(String(e)));
    }
    try {
      if (this.state.redisWorker) {
        await this.state.redisWorker.cleanup();
        this.state.redisWorker = null;
      }
    } catch (e) {
      errors.push(e instanceof Error ? e : new Error(String(e)));
    }
    try {
      if (this.state.chessManager) {
        this.state.chessManager.shutdown();
        this.state.chessManager = null;
      }
    } catch (e) {
      errors.push(e instanceof Error ? e : new Error(String(e)));
    }
    if (errors.length > 0) {
      console.error(
        JSON.stringify({
          event: 'bdd-cleanup-failures',
          count: errors.length,
          messages: errors.map((e) => e.message),
          timestamp: new Date().toISOString(),
        }),
      );
      throw new Error(
        `BDD cleanup failed (${errors.length} errors): ${errors.map((e) => e.message).join('; ')}`,
      );
    }
  },
);
