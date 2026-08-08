import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { IMatchmakingQueue, MatchResult } from '../src/infra/interfaces.js';
import type { PublicClient, WalletClient } from 'viem';
import type { Config } from '../src/config.js';
import { DuelCreator } from '../src/duels/creator.js';
import { MatchmakingQueue } from '../src/matchmaking/queue.js';
import { RedisMatchmakingQueue } from '../src/matchmaking/redis-queue.js';
import { NonceQueue } from '../src/operator/nonce-queue.js';
import { createBDDMockRedis } from './bdd-mock-redis.js';
import { NonceManager } from '../src/auth/nonce.js';
import { createMockConfig, TestableSiweVerifier } from '../../../specs/support/bdd-auth-fixtures.js';
// ── Capa 1 testable services (same-process BDD infrastructure) ───────────────
import { TypedEventBus } from '../src/infra/event-bus.js';
import { TestableSessionManager } from './bdd-session-manager.js';
import { TestableDeliveryManager } from './bdd-delivery-manager.js';
import { TestableDuelState, type DuelStatus } from './bdd-testable-duel-state.js';
import { FakeSocket, createFakeSocket, type FakeSocketMessage } from './bdd-fake-ws.js';

// ── Re-exports for BDD step definitions ─────────────────────────────────────

export type { FakeSocket, FakeSocketMessage };
export { createFakeSocket };
export type { TestableSessionManager, TestableDeliveryManager, TestableDuelState, DuelStatus };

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
    writeContract: async () => '0x' + 'ff'.repeat(32) as `0x${string}`,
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
    throw new Error(`Unknown tier: "${tierName}" — must be one of ${Object.keys(TIER_NAMES).join(', ')}`);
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
 * same-process testable services (A1–A5).
 * Returns BDDWorker with all 7 fields.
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

  return {
    matchmaking,
    duelCreator,
    cleanup: async () => {
      sessionManager.closeAll(1000, 'test-cleanup');
      deliveryManager.reset();
      duelState.reset();
      bus.removeAllListeners();
      await matchmaking.clear();
    },
    duelState,
    bus,
    sessionManager,
    deliveryManager,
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

import { TestableVault } from '../src/testable-vault.js';

interface BDDVaultFactory {
  create(): TestableVault;
}

export function bootBDDVaultHelper(): BDDVaultFactory {
  return {
    create: () => new TestableVault(),
  };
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