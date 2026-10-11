/**
 * WS helpers for BDD tests — real production handlers.
 *
 * Provides infrastructure to call production handlers
 * (handleJoinQueue, handleLeaveQueue, etc.) from BDD steps,
 * simulating a WebSocket via a mocked send function.
 *
 * NOTE: We don't import makeHandlerDeps here directly because handler-deps.ts
 * imports vitest::vi, which crashes when Cucumber loads the file as CommonJS.
 * Instead, steps create deps inline via buildTestDeps().
 */

import type { PublicClient } from 'viem';
import type { SiweVerifier } from '../../apps/worker/src/auth/siwe.js';
import type { Config } from '../../apps/worker/src/config.js';
import type { DuelCreator } from '../../apps/worker/src/duels/creator.js';
import type { DuelStateManager } from '../../apps/worker/src/duels/state.js';
import type { TypedEventBus } from '../../apps/worker/src/infra/event-bus.js';
import type {
  DuelEntry,
  IMatchmakingQueue,
  PlayerEntry,
} from '../../apps/worker/src/infra/interfaces.js';
import type { MatchmakingQueue } from '../../apps/worker/src/matchmaking/queue.js';
import type { HandlerDeps } from '../../apps/worker/src/ws/handlers.js';
import type { SessionManager } from '../../apps/worker/src/ws/sessions.js';

/** Fake WebSocket that captures every message sent. */
export interface FakeWs {
  messagesSent: Array<{ type: string; payload?: Record<string, unknown> }>;
  sentRaw: string[];
  readyState: number;
  close: (code?: number, reason?: string) => void;
  ping: (data?: string | Buffer) => void;
  send: (data: string | Buffer) => void;
  on: (...args: unknown[]) => void;
  removeAllListeners: (...args: unknown[]) => void;
  address?: string;
  authenticated: boolean;
  connectedAt: number;
  isAlive: boolean;
  rateLimitViolations: number;
  lastAuthValidation: number;
}

/** Shared context across the steps of one scenario. */
export interface BddWsContext {
  ws: FakeWs;
  deps: HandlerDeps;
  lastError: string | null;
}

/** Creates vi.fn() mockers without importing vitest (avoids CJS/CommonJS errors). */
function createMockFn(impl?: (...args: unknown[]) => unknown): (...args: unknown[]) => unknown {
  return ((...args: unknown[]) => (impl ? impl(...args) : undefined)) as (
    ...args: unknown[]
  ) => unknown;
}

/**
 * Creates a fake WebSocket with captured messages.
 * readyState: 1 = OPEN (WebSocket.OPEN).
 * send/captures ServerMessage payloads.
 */
export function createFakeWs(address: string): FakeWs {
  const messagesSent: Array<{ type: string; payload?: Record<string, unknown> }> = [];
  const sentRaw: string[] = [];

  const fakeWs = {
    messagesSent,
    sentRaw,
    address,
    authenticated: true,
    connectedAt: Date.now(),
    isAlive: true,
    rateLimitViolations: 0,
    lastAuthValidation: Date.now(),
    readyState: 1,
    close: createMockFn(() => {
      fakeWs.readyState = 3;
    }),
    ping: createMockFn(),
    send: ((data: string) => {
      sentRaw.push(data);
      try {
        const parsed = JSON.parse(data);
        messagesSent.push(parsed);
      } catch {
        messagesSent.push({ type: 'unparseable', payload: { raw: data } });
      }
    }) as unknown as (data: string) => void,
    on: createMockFn(),
    removeAllListeners: createMockFn(),
  } as unknown as FakeWs;

  return fakeWs;
}

/**
 * Builds HandlerDeps with default test values.
 *
 * Equivalent to makeHandlerDeps() from __tests__/factories/handler-deps.ts
 * but built inline to avoid vitest::vi import during Cucumber module loading
 * (which fails with CommonJS).
 */
export function buildTestDeps(): HandlerDeps {
  const queue = new (class implements IMatchmakingQueue {
    queues = new Map<string, PlayerEntry[]>();
    playerQueues = new Map<string, string>();
    inDuel = new Map<string, DuelEntry>();
    matchedPlayers = new Set<string>();

    async addPlayer(
      address: `0x${string}`,
      tierId: number,
      gameType?: number,
    ): Promise<import('../../apps/worker/src/infra/interfaces.js').AddResult> {
      if (this.playerQueues.has(address)) {
        return {
          success: false,
          errorCode: 'ALREADY_IN_QUEUE',
          errorMessage: 'Player already in queue',
        };
      }
      if (this.inDuel.has(address) || this.matchedPlayers.has(address)) {
        return {
          success: false,
          errorCode: 'ALREADY_IN_DUEL',
          errorMessage: 'Player already in duel',
        };
      }
      const key = `${tierId}:${gameType ?? '_instant_'}`;
      let arr = this.queues.get(key);
      if (!arr) {
        arr = [];
        this.queues.set(key, arr);
      }
      arr.push({
        address,
        tierId,
        gameType: gameType as
          | import('../../packages/shared/src/types/duel.js').GameType
          | undefined,
        joinedAt: Date.now(),
      });
      this.playerQueues.set(address, key);
      return { success: true, position: arr.length };
    }

    async getPlayerQueueInfo(address: `0x${string}`): Promise<{
      tierId: number;
      gameType: import('../../packages/shared/src/types/duel.js').GameType | undefined;
    } | null> {
      const key = this.playerQueues.get(address);
      if (!key) return null;
      const [tierStr, gameStr] = key.split(':');
      return {
        tierId: Number(tierStr) || 1,
        gameType:
          gameStr === '_instant_'
            ? undefined
            : (Number(gameStr) as import('../../packages/shared/src/types/duel.js').GameType),
      } as unknown as {
        tierId: number;
        gameType: import('../../packages/shared/src/types/duel.js').GameType | undefined;
      } | null;
    }

    async removePlayer(_address: `0x${string}`, _disconnect?: boolean): Promise<boolean> {
      return this.playerQueues.delete(_address);
    }

    async tryMatch(
      _tierId?: number,
      _gameType?: number,
    ): Promise<import('../../apps/worker/src/infra/interfaces.js').MatchResult | null> {
      return null;
    }

    async clearDuel(_address: `0x${string}`): Promise<void> {}

    async isInQueue(_address: `0x${string}`): Promise<boolean> {
      return false;
    }

    async isInGracePeriod(_address: `0x${string}`): Promise<boolean> {
      return false;
    }

    async isInDuel(_address: `0x${string}`): Promise<boolean> {
      return false;
    }

    async getDuelPartner(_address: `0x${string}`): Promise<`0x${string}` | null> {
      return null;
    }

    async queueDepth(_tierId?: number, _gameType?: number): Promise<number> {
      return 0;
    }

    async getTotalWaiting(): Promise<number> {
      return 0;
    }

    async getTotalInDuel(): Promise<number> {
      return 0;
    }

    async clear(): Promise<void> {}
  })() as unknown as MatchmakingQueue;

  return {
    redis: undefined,
    matchmaking: queue,
    duelCreator: {
      createDuel: createMockFn(async () => {}),
    } as DuelCreator,
    sessions: {
      notifyPlayers: createMockFn(),
      notifyPlayer: createMockFn(() => true),
      get: createMockFn(),
      getWs: createMockFn(),
    } as unknown as SessionManager,
    siweVerifier: {} as SiweVerifier,
    duelState: new (class {
      duels = new Map<string, import('../../apps/worker/src/duels/state.js').WorkerDuel>();
      pendingVrf = new Map<string, string>();

      getDuel(_duelId: string) {
        return undefined;
      }
      clearPlayerDuels(_address: `0x${string}`): void {}
    })() as unknown as DuelStateManager,
    config: {
      port: 8080,
      chainId: 202601,
      roninRpcUrl: 'https://saigon-testnet.roninchain.com/rpc',
      // No fallback endpoints in the BDD stub: buildRpcUrls keeps the primary only.
      roninRpcFallbackUrls: '',
      // W1.1 dedup window: match the worker default.
      wsRequestIdReplayWindowMs: 300000,
      roninWsUrl: '',
      roninWsApiKey: '',
      operatorPrivateKey:
        '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
      vaultAddress: '0x000000000000000000000000000000000000dead' as `0x${string}`,
      usdcAddress: '0x000000000000000000000000000000000000dead' as `0x${string}`,
      vrfAddress: '0x000000000000000000000000000000000000dead' as `0x${string}`,
      siweDomains: {
        allowed: new Set(),
      } as unknown as import('../../apps/worker/src/auth/origin-validator.js').OriginValidator,
      siweVerboseAuthLog: false,
      waypointClientId: undefined,
      nodeEnv: 'test',
      allowedOrigins: {
        allowed: new Set(),
      } as unknown as import('../../apps/worker/src/auth/origin-validator.js').OriginValidator,
      drainingSeconds: 30,
      redisUrl: '',
      botEnabled: true,
      botAddress: '0xb070000000000000000000000000000000000dead' as `0x${string}`,
      botPrivateKey: '',
      botMatchDelayMs: 5000,
      maxQueueWaitMs: 60_000,
      testnetVrfAddress: '' as const,
      vrfAutoFulfillQa: false,
      vrfUseXstate: false,
      vrfTimeoutMs: 300_000,
      vrfCheckIntervalMs: 60_000,
      vaultDeployBlock: 0,
      eventsPollIntervalMs: 2000,
      reaperIntervalMs: 30_000,
      reaperInstantTimeoutMs: 90_000,
      reaperSkillTimeoutMs: 150_000,
      reaperEmergencyTimeoutBlocks: 300,
      fallbackResolveAfterBlocks: 300,
      reaperVrfTimeoutBlocks: 20,
      duelExpirationBlocks: 0,
      trustProxy: false,
      trustedProxyCidrs: [] as readonly string[],
      maxConnectionsPerIp: 3,
      chessTimeLimitMs: 60_000,
      chessMaxConcurrentGames: 100,
      chessBotDelayMinMs: 300,
      chessBotDelayMaxMs: 800,
      chessDisconnectGraceMs: 60_000,
      vrfEstimatorGasPriceFloorGwei: 21,
      vrfEstimatorBufferBps: 15_000,
      vrfCallbackGasLimit: 500_000,
      sagaTimeoutMs: 45_000,
      stockfishPath: '',
      engineDetectionEnabled: false,
      engineAnalysisConcurrency: 1,
      engineNodesPerMove: 500,
      engineMaxAnalysisMs: 30_000,
      engineQueueMaxPending: 100,
      engineSamplePercent: 2,
      engineStdCplThreshold: 80,
      engineCvThreshold: 60,
      engineMinMoves: 8,
      engineCalibrationMode: true,
      featureFlags: {},
    } as Config as unknown as Config,
    publicClient: {
      readContract: createMockFn((_args: unknown): unknown => {
        const fn = (
          Array.isArray(_args) ? (_args[0] as { functionName: string })?.functionName : undefined
        ) as string | undefined;
        if (fn === 'balances') return 100_000_000n;
        if (fn === 'inDuel') return false;
        return 0n;
      }),
    } as PublicClient,
    bus: { emit: createMockFn() } as unknown as TypedEventBus,
    playerMutex: undefined,
  } satisfies HandlerDeps;
}

/** Creates a complete BddWsContext for handler tests. */
export function createBddWsContext(address: string): BddWsContext {
  return {
    ws: createFakeWs(address),
    deps: buildTestDeps(),
    lastError: null,
  };
}

/** Finds a sent message by type. */
export function findMessage(ctx: BddWsContext, type: string): Record<string, unknown> | undefined {
  return ctx.ws.messagesSent?.find((m) => m.type === type);
}

/** Gets the last error sent. */
export function getLastError(ctx: BddWsContext): Record<string, unknown> | undefined {
  return ctx.ws.messagesSent?.find((m) => m.type === 'error');
}
