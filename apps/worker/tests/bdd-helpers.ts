import type { GameType } from '@cryptoduels/shared/types/duel';
import {
  createMockConfig,
  TestableSiweVerifier,
} from '@cryptoduels/specs/support/bdd-auth-fixtures.js';
import type { Redis } from 'ioredis';
import type { Log } from 'viem';
import { NonceManager } from '../src/auth/nonce.js';
import type { Config } from '../src/config.js';
import { systemClock } from '../src/duels/adapters/system-clock.js';
import {
  type RandomnessAdapterDeps,
  ViemRandomnessAdapter,
} from '../src/duels/adapters/viem-randomness-adapter.js';
import {
  type VaultAdapterDeps,
  ViemVaultAdapter,
} from '../src/duels/adapters/viem-vault-adapter.js';
import { DuelCreator } from '../src/duels/creator.js';
// ── Capa 1 testable services (same-process BDD infrastructure) ───────────────
import { TypedEventBus } from '../src/infra/event-bus.js';
import { MatchmakingQueue } from '../src/matchmaking/queue.js';
import { NonceQueue } from '../src/operator/nonce-queue.js';
import { TestableDeliveryManager } from './bdd-delivery-manager.js';
import { createFakeSocket, type FakeSocket, type FakeSocketMessage } from './bdd-fake-ws.js';
import { createBDDMockRedis } from './bdd-mock-redis.js';
import { TestableSessionManager } from './bdd-session-manager.js';
import { type DuelStatus, TestableDuelState } from './bdd-testable-duel-state.js';
// ── Capa 2: EventProcessor + TestableVault (auth deposit/withdraw) ──────────

import { ChessBot } from '../src/chess/bot.js';
// ── Capa 3: Chess/Pong game managers + bot ─────────────────────────────
import { ChessGameManager } from '../src/chess/game-manager.js';
import type { DuelStateManager } from '../src/duels/state.js';
import { EventProcessor } from '../src/events/processor.js';
import { PongGameManager } from '../src/games/pong/game-manager.js';
import { TestableVault } from '../src/testable-vault.js';
import type { DeliveryManager } from '../src/ws/delivery-manager.js';
import type { SessionManager } from '../src/ws/sessions.js';
import { MockCreateDuelSaga } from './bdd-mock-saga.js';

// ── EventListener + MockPublicClient (Capa 4: on-chain event subscription) ─

import { EventListener } from '../src/events/listener.js';
import { InMemoryCheckpointStore } from '../src/infra/interfaces.js';
import { MockPublicClient } from '../test-support/mock-public-client.js';

// ── BDD client helpers (viem mocks, tiers, players, SIWE stub) ────────────

import type { BDDPlayer } from './bdd-helpers-clients.js';
import {
  makePlayerFactory,
  mockPublicClient,
  mockSiweVerifier,
  mockWalletClient,
} from './bdd-helpers-clients.js';

/** Vault contract address — used by EventProcessor for ABI decoding */
const VAULT_ADDRESS = '0x3333333333333333333333333333333333333333' as `0x${string}`;

// ── Re-exports from bdd-helpers-clients (viem mocks, tiers, players, SIWE stub) ──

export type { BDDPlayer } from './bdd-helpers-clients.js';
export {
  createBDDPlayer,
  ETH_ADDRESS_LENGTH,
  makePlayerFactory,
  mockPublicClient,
  mockSiweVerifier,
  mockWalletClient,
  resolveTierId,
  TIER_NAMES,
} from './bdd-helpers-clients.js';

// ── Re-exports for BDD step definitions ─────────────────────────────────────

export type {
  DuelStatus,
  FakeSocket,
  FakeSocketMessage,
  TestableDeliveryManager,
  TestableDuelState,
  TestableSessionManager,
};
export { createFakeSocket, EventProcessor, VAULT_ADDRESS };

// ── BDDWorker interface (A5) ────────────────────────────────────────────────

/**
 * Full BDD worker containing both production bridges (matchmaking, duelCreator)
 * and same-process testable services (duelState, bus, sessionManager, deliveryManager).
 *
 * Backward-compatible: existing consumers read only matchmaking/duelCreator/cleanup.
 */
export interface BDDWorker {
  // Existing (backward-compatible)
  readonly matchmaking: MatchmakingQueue;
  readonly duelCreator: DuelCreator;
  readonly cleanup: () => Promise<void>;
  // New Capa 1 services
  readonly duelState: TestableDuelState;
  readonly bus: TypedEventBus;
  readonly sessionManager: TestableSessionManager;
  readonly deliveryManager: TestableDeliveryManager;
  // New Capa 2: EventProcessor + TestableVault (auth deposit/withdraw/balance)
  readonly eventProcessor: EventProcessor;
  readonly vault: TestableVault;
  // New Capa 2: Mock saga for accept-bot BDD scenarios
  readonly mockSaga: MockCreateDuelSaga;
  // New Capa 3: Chess/Pong game managers (skill games)
  readonly chessManager: ChessGameManager;
  readonly chessBot: ChessBot;
  readonly pongManager: PongGameManager;
  /** Pong ended-games registry — { duelId → { reason } } for BDD assertions. */
  readonly pongEndedGames: Map<bigint, { reason: string }>;
  // New Capa 4: EventListener + MockPublicClient (on-chain event subscription)
  readonly _checkpointStore: import('../src/infra/interfaces.js').ICheckpointStore;
  readonly eventListener?: EventListener;
  readonly mockPublicClient: MockPublicClient;
}

function _notImplemented(name: string): never {
  throw new Error(`NotImplemented: ${name}() is not mocked in BDD helpers`);
}

// ── Worker boot (extended with Capa 1 services) ──────────────────────

/**
 * Boot a BDD-ready worker with in-memory matchmaking, mocked RPC, and Capa 1
 * same-process testable services (A1–A5) plus Capa 2 EventProcessor.
 * Returns BDDWorker with all 8 fields.
 */
export function bootBDDWorker(): BDDWorker {
  const matchmaking = new MatchmakingQueue();

  const bddCfg = {
    vaultAddress: '0x3333333333333333333333333333333333333333' as `0x${string}`,
    vrfAddress: '0x4444444444444444444444444444444444444444' as `0x${string}`,
    testnetVrfAddress: '',
    chainId: 2020,
    roninRpcUrl: 'https://rpc.example.com',
  } as Config;
  const bddPublicClient = mockPublicClient();
  const bddWalletClient = mockWalletClient();
  const bddNonceQueue = new NonceQueue(
    mockPublicClient(),
    '0x0000000000000000000000000000000000000000' as `0x${string}`,
  );

  const duelCreator = new DuelCreator(
    new ViemVaultAdapter({
      publicClient: bddPublicClient,
      walletClient: bddWalletClient,
      nonceQueue: bddNonceQueue,
      cfg: bddCfg,
      account: bddWalletClient.account,
    } as unknown as VaultAdapterDeps),
    new ViemRandomnessAdapter({
      publicClient: bddPublicClient,
      walletClient: bddWalletClient,
      nonceQueue: bddNonceQueue,
      cfg: bddCfg,
      account: bddWalletClient.account,
    } as unknown as RandomnessAdapterDeps),
    systemClock,
    bddCfg,
  );

  // Capa 1: same-process testable services (order: session → delivery → duelState → bus)
  const sessionManager = new TestableSessionManager();
  const deliveryManager = new TestableDeliveryManager(sessionManager);
  const duelState = new TestableDuelState();
  const bus = new TypedEventBus();

  // Capa 2: EventProcessor + TestableVault (same-process auth deposit/withdraw/balance)
  const vault = new TestableVault();
  _setGlobalVault(vault); // register for step defs access
  const eventProcessor = new EventProcessor(
    duelState as unknown as DuelStateManager,
    sessionManager as unknown as SessionManager,
    matchmaking,
    bus,
    mockPublicClient(),
    VAULT_ADDRESS,
    deliveryManager as unknown as DeliveryManager,
    undefined, // chessGameManager
    undefined, // pongGameManager
    undefined, // pongEndedGames
  );

  // Capa 2: Mock saga for accept-bot BDD scenarios
  const mockSaga = new MockCreateDuelSaga(vault, duelState, bus, sessionManager);

  // Capa 3: Chess/Pong game managers for skill-game BDD scenarios
  const chessManager = new ChessGameManager(
    { chessTimeLimitMs: 60_000, chessMaxConcurrentGames: 20 },
    async () => {
      /* no-op — BDD scenarios handle game end via duelState */
    },
  );
  const chessBot = new ChessBot(chessManager, {
    chessBotDelayMinMs: 100,
    chessBotDelayMaxMs: 2000,
  });
  const pongManager = new PongGameManager();
  const pongEndedGames = new Map<bigint, { reason: string }>();
  pongManager.setGameEndHandler((ctx) => {
    pongEndedGames.set(ctx.game.state.duelId, { reason: ctx.reason });
  });

  // Capa 4: MockPublicClient + EventListener (on-chain event subscription)
  const mockPubClient = new MockPublicClient();
  mockPubClient.setBlockNumber(1000n);
  const checkpointStore = new InMemoryCheckpointStore();
  const eventListener = new EventListener(
    mockPubClient.getPublicClient(),
    null, // no WS client — BDD uses HTTP polling
    { eventsPollIntervalMs: 100 } as Config,
    async (logs: Log[]) => {
      await eventProcessor.processLogs(logs);
    },
    checkpointStore,
  );

  return {
    matchmaking,
    duelCreator,
    cleanup: async () => {
      sessionManager.closeAll(1000, 'test-cleanup');
      deliveryManager.reset();
      duelState.reset();
      bus.removeAllListeners();
      // Access private processedEvents Set via type cast.
      (eventProcessor as unknown as { processedEvents?: Set<string> }).processedEvents?.clear();
      vault.reset();
      chessManager.shutdown();
      chessBot.shutdown();
      pongManager.shutdown();
      pongEndedGames.clear();
      if (eventListener) {
        (eventListener as { stop?: () => void }).stop?.();
      }
      await matchmaking.clear();
    },
    duelState,
    bus,
    sessionManager,
    deliveryManager,
    eventProcessor,
    vault,
    mockSaga,
    chessManager,
    chessBot,
    pongManager,
    pongEndedGames,
    eventListener,
    _checkpointStore: checkpointStore,
    mockPublicClient: mockPubClient,
  };
}

// ── BDD Auth SIWE helper ─────────────────────────────────────────────

import type { BDDAuthHelper } from '@cryptoduels/specs/support/bdd-auth-state.js';

export function bootBDDAuthHelper(): BDDAuthHelper {
  const redis = createBDDMockRedis();
  const nonceManager = new NonceManager(redis as unknown as NonceManager['redis']);
  const config = createMockConfig();
  const verifier = new TestableSiweVerifier(nonceManager, config);
  return { nonceManager, verifier, redis: redis as unknown as BDDAuthHelper['redis'] };
}

// ── Redis-backed matchmaking factory ──────────────────────────────────

/**
 * Boot a RedisMatchmakingQueue backed by BDD mock Redis.
 * Uses dynamic import to avoid import.meta.url issues with CommonJS tsconfig.
 */
export async function bootBDDRedisWorker(): Promise<{
  matchmaking: import('../src/infra/interfaces.js').IMatchmakingQueue;
  redis: ReturnType<typeof createBDDMockRedis>;
  cleanup: () => Promise<void>;
}> {
  const { RedisMatchmakingQueue } = await import('../src/matchmaking/redis-queue.js');
  const redis = createBDDMockRedis();
  const matchmaking = new RedisMatchmakingQueue(redis as unknown as Redis);
  return {
    matchmaking,
    redis,
    cleanup: async () => {
      await matchmaking.clear();
      redis.disconnect();
    },
  };
}

// ── BDD Vault helper ──────────────────────────────────────────────────

// TestableVault already imported above with Capa 2 EventProcessor

interface BDDVaultFactory {
  create(): TestableVault;
}

// ── WS HandlerDeps factory (Capa 2) ───────────────────────────────────────

import type { HandlerDeps } from '../src/ws/handlers.js';

/** Minimal Config subset for WS handler deps in BDD tests. */
interface BDDConfig {
  botEnabled: boolean;
  botAddress: string;
  sagaTimeoutMs?: number;
  [key: string]: unknown;
}

/** Shared mock config for all handler deps — satisfies HandlerDeps.config. */
const _mockConfig: BDDConfig = {
  botEnabled: false,
  botAddress: '',
};

/**
 * Build HandlerDeps from a BDDWorker instance.
 *
 * Maps BDDWorker fields to the HandlerDeps interface the WS command
 * handlers expect so BDD scenarios can exercise them same-process.
 *
 * Testable services (TestableSessionManager, TestableDuelState, etc.) are
 * compatible with production interfaces via structural duck typing — they
 * expose the same public methods.
 *
 * @param bddWorker — the BDD worker instance (booted via bootBDDWorker).
 * @returns HandlerDeps ready to pass to handleChoose, handleLeaveQueue, etc.
 */
export function buildHandlerDeps(bddWorker: BDDWorker): HandlerDeps {
  const redis = createBDDMockRedis();
  return {
    sessions: bddWorker.sessionManager as unknown as HandlerDeps['sessions'],
    siweVerifier: mockSiweVerifier(),
    matchmaking: bddWorker.matchmaking,
    duelCreator: bddWorker.duelCreator,
    duelState: bddWorker.duelState as unknown as HandlerDeps['duelState'],
    config: _mockConfig as unknown as Config,
    publicClient: mockPublicClient(),
    bus: bddWorker.bus,
    deliveryManager: bddWorker.deliveryManager as unknown as HandlerDeps['deliveryManager'],
    playerMutex: null,
    redis: redis as unknown as HandlerDeps['redis'],
    chessManager: bddWorker.chessManager,
    chessBot: bddWorker.chessBot,
    pongManager: bddWorker.pongManager,
    onCompensationRequeue: undefined,
    fencingToken: undefined,
    pauseController: undefined,
  };
}

// ── Global vault reference (accessed by BDD step defs) ──────────────

let _globalVault: TestableVault | null = null;

/** Get the global vault reference (for step defs without worker access). */
export function _getGlobalVault(): TestableVault | null {
  return _globalVault;
}

/** Register the global vault reference (called from bootBDDWorker). */
function _setGlobalVault(v: TestableVault): void {
  _globalVault = v;
}

export function bootBDDVaultHelper(): BDDVaultFactory {
  return {
    create: () => new TestableVault(),
  };
}

/**
 * Sync the auth state (redisBalance, usdcBalance, inDuel, minWithdraw)
 * into TestableVault. Called in the Before hook of hooks.ts for each
 * scenario that uses auth-deposit/withdraw BDD specs.
 */
export function syncAuthToVault(
  vault: TestableVault,
  usdcBalance?: number,
  vaultBalance?: number,
  hasActiveDuel?: boolean,
  vaultMinWithdraw?: number,
): void {
  if (typeof usdcBalance === 'number' && usdcBalance > 0) {
    vault.seedUsdcBalance(
      '0x0000000000000000000000000000000000000001' as `0x${string}`,
      BigInt(usdcBalance * 1_000_000),
    );
  }
  if (typeof vaultBalance === 'number' && vaultBalance > 0) {
    vault.seedVaultBalance(
      '0x0000000000000000000000000000000000000001' as `0x${string}`,
      BigInt(vaultBalance * 1_000_000),
    );
  }
  if (hasActiveDuel === true) {
    vault.setPlayerInDuel('0x0000000000000000000000000000000000000001' as `0x${string}`, true);
  }
  if (typeof vaultMinWithdraw === 'number' && vaultMinWithdraw > 0) {
    vault.setMinWithdrawAmount(BigInt(vaultMinWithdraw * 1_000_000));
  }
}

// ── Seeded match helper ──────────────────────────────────────────────
export async function seededMatch(
  matchmaking: MatchmakingQueue,
  tierId: number,
  gameType: GameType,
): Promise<[BDDPlayer, BDDPlayer]> {
  const factory = makePlayerFactory();
  const p1 = factory(tierId, gameType);
  const p2 = factory(tierId, gameType);

  await matchmaking.addPlayer(p1.address, p1.tierId, p1.gameType);
  await matchmaking.addPlayer(p2.address, p2.tierId, p2.gameType);

  return [p1, p2];
}
