import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { Log, PublicClient, WalletClient } from 'viem';
import {
  createMockConfig,
  TestableSiweVerifier,
} from '../../../specs/support/bdd-auth-fixtures.js';
import { NonceManager } from '../src/auth/nonce.js';
import type { Config } from '../src/config.js';
import { DuelCreator } from '../src/duels/creator.js';
// ── Capa 1 testable services (same-process BDD infrastructure) ───────────────
import { TypedEventBus } from '../src/infra/event-bus.js';
import type { IMatchmakingQueue, MatchResult } from '../src/infra/interfaces.js';
import { MatchmakingQueue } from '../src/matchmaking/queue.js';
import { RedisMatchmakingQueue } from '../src/matchmaking/redis-queue.js';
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
import { MockPublicClient } from '../src/testing/mock-public-client.js';

/** Vault contract address — used by EventProcessor for ABI decoding */
const VAULT_ADDRESS = '0x3333333333333333333333333333333333333333' as `0x${string}`;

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

function mockPublicClient(): PublicClient {
  return {
    getTransactionCount: async () => 0,
    getBlock: async () => ({ baseFeePerGas: 20_000_000_000n }),
    readContract: async () => 100_000n,
    simulateContract: async () => ({
      request: { to: '0x0000000000000000000000000000000000000000' as `0x${string}`, data: '0x' },
    }),
    waitForTransactionReceipt: async () => ({ status: 'success' as const, blockNumber: 100n }),
  } as unknown as PublicClient;
}

function mockWalletClient(): WalletClient {
  return {
    account: { address: '0x' + 'aa'.repeat(20) } as WalletClient['account'],
    writeContract: async () => ('0x' + 'ff'.repeat(32)) as `0x${string}`,
  } as unknown as WalletClient;
}

// ── Tier name mapping ────────────────────────────────────────────────

const TIER_NAMES = {
  TIER_1: 1,
  TIER_2: 2,
  TIER_3: 3,
  TIER_4: 4,
  TIER_5: 5,
  TIER_6: 6,
} as const;

export function resolveTierId(tierName: string): number {
  const key = tierName.trim() as keyof typeof TIER_NAMES;
  const id = TIER_NAMES[key];
  if (id === undefined) {
    throw new Error(
      `Unknown tier: "${tierName}" — must be one of ${Object.keys(TIER_NAMES).join(', ')}`,
    );
  }
  return id;
}

// ── BDD Player ───────────────────────────────────────────────────────

/** Length of an Ethereum hex address including 0x prefix. */
export const ETH_ADDRESS_LENGTH = 42;

export interface BDDPlayer {
  address: `0x${string}`;
  tierId: number;
  gameType: GameType;
}

/**
 * Create a BDD player from a wallet label string.
 * Normalizes the address and assigns tier + gameType.
 */
export function createBDDPlayer(
  wallet: string,
  tierName = 'TIER_1',
  gameType: GameType = 0,
): BDDPlayer {
  const padded = wallet.padEnd(ETH_ADDRESS_LENGTH, '0');
  const address: `0x${string}` = padded.toLowerCase() as `0x${string}`;
  const tierId = resolveTierId(tierName);
  return { address, tierId, gameType };
}

// ── Worker boot (extended with Capa 1 services) ──────────────────────

/**
 * Boot a BDD-ready worker with in-memory matchmaking, mocked RPC, and Capa 1
 * same-process testable services (A1–A5) plus Capa 2 EventProcessor.
 * Returns BDDWorker with all 8 fields.
 */
export function bootBDDWorker(): BDDWorker {
  const matchmaking = new MatchmakingQueue();

  const duelCreator = new DuelCreator(
    mockWalletClient(),
    mockPublicClient(),
    new NonceQueue(
      mockPublicClient(),
      '0x0000000000000000000000000000000000000000' as `0x${string}`,
    ),
    {
      vaultAddress: '0x3333333333333333333333333333333333333333' as `0x${string}`,
      vrfAddress: '0x4444444444444444444444444444444444444444' as `0x${string}`,
      testnetVrfAddress: '',
      chainId: 2020,
      roninRpcUrl: 'https://rpc.example.com',
    } as Config,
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
      (eventProcessor as any).processedEvents?.clear();
      vault.reset();
      chessManager.shutdown();
      chessBot.shutdown();
      pongManager.shutdown();
      pongEndedGames.clear();
      if (eventListener) {
        (eventListener as any).stop?.();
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

import type { AuthResult, BDDAuthHelper } from '../../../specs/support/bdd-auth-state.js';

export function bootBDDAuthHelper(): BDDAuthHelper {
  const redis = createBDDMockRedis();
  const nonceManager = new NonceManager(redis as unknown as NonceManager['redis']);
  const config = createMockConfig();
  const verifier = new TestableSiweVerifier(nonceManager, config);
  return { nonceManager, verifier, redis: redis as unknown as BDDAuthHelper['redis'] };
}

// ── Redis-backed matchmaking factory ──────────────────────────────────

/**
 * Boot a RedisMatchmakingQueue backed by ioredis-mock.
 * Uses dynamic import to avoid import.meta.url issues with CommonJS tsconfig.
 */
export async function bootBDDRedisWorker(): Promise<{
  matchmaking: import('../src/infra/interfaces.js').IMatchmakingQueue;
  redis: ReturnType<typeof createBDDMockRedis>;
  cleanup: () => Promise<void>;
}> {
  const { RedisMatchmakingQueue } = await import('../src/matchmaking/redis-queue.js');
  const redis = createBDDMockRedis();
  const matchmaking = new RedisMatchmakingQueue(redis as any);
  return {
    matchmaking,
    redis,
    cleanup: async () => {
      await matchmaking.clear();
      redis.disconnect();
    },
  };
}

// ── Predefined players ───────────────────────────────────────────────

/** Build a factory that emits sequential player addresses. */
export function makePlayerFactory(): (tierId?: number, gameType?: GameType) => BDDPlayer {
  let counter = 0;

  return (tierId = 1, gameType = 0 as GameType): BDDPlayer => {
    counter += 1;
    const padded = counter.toString().padStart(40, '0');
    const address: `0x${string}` = `0x${padded}` as `0x${string}`;
    return { address, tierId, gameType };
  };
}

// ── BDD Vault helper ──────────────────────────────────────────────────

// TestableVault already imported above with Capa 2 EventProcessor

interface BDDVaultFactory {
  create(): TestableVault;
}

// ── WS HandlerDeps factory (Capa 2) ───────────────────────────────────────

import type { SiweVerifier } from '../src/auth/siwe.js';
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

/** Create a SIWE verifier stub — satisfy SiweVerifier for handler deps. */
function _mockSiweVerifier(): SiweVerifier {
  return {
    async verify(_messageStr: string, _signature: string, _expectedNonce: string) {
      return { success: true, address: ('0x' + '00'.repeat(20)) as `0x${string}` };
    },
  } as SiweVerifier;
}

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
    siweVerifier: _mockSiweVerifier(),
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

/** Obtén la referencia global al vault (para step defs que no tienen acceso al worker). */
export function _getGlobalVault(): TestableVault | null {
  return _globalVault;
}

/** Registra la referencia global del vault (llamado desde bootBDDWorker). */
function _setGlobalVault(v: TestableVault): void {
  _globalVault = v;
}

export function bootBDDVaultHelper(): BDDVaultFactory {
  return {
    create: () => new TestableVault(),
  };
}

/**
 * Sincroniza el auth state (redisBalance, usdcBalance, inDuel, minWithdraw)
 * en el TestableVault. Se llama en el Before hook de hooks.ts para cada
 * escenario que use auth-deposit/withdraw BDD specs.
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
    (vault as { minWithdrawAmount: bigint }).minWithdrawAmount = BigInt(
      vaultMinWithdraw * 1_000_000,
    );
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
