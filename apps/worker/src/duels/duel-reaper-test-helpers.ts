/**
 * Shared helpers and fixtures for DuelReaper test files.
 * NOT a test file — no .test. suffix.
 */

import { vi } from 'vitest';
import { COIN_FLIP, PLAYER_A, PLAYER_B, VAULT } from '../__tests__/factories/constants.js';
import { makeNonceQueue } from './creator-test-helpers.js';
import { DuelReaper } from './duel-reaper.js';
import type { WorkerDuel } from './state.js';

export const TX_HASH = '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';

export function defaultConfig() {
  return {
    reaperIntervalMs: 5_000,
    reaperInstantTimeoutMs: 30_000,
    reaperSkillTimeoutMs: 120_000,
    reaperEmergencyTimeoutBlocks: 100,
    fallbackResolveAfterBlocks: 300,
    // Fallback scenarios need a window LONGER than the fallback ladder, because
    // the reaper now refunds at the production 10-minute window (300) before the
    // ladder can finish. Tests for that priority set duelExpirationBlocks to 300
    // explicitly; the default fixture models an operator who raised the window.
    duelExpirationBlocks: 7_200,
    vaultAddress: VAULT,
  };
}

export function makeDuel(overrides: Partial<WorkerDuel> = {}): WorkerDuel {
  return {
    duelId: 1n,
    player1: PLAYER_A,
    player2: PLAYER_B,
    gameType: COIN_FLIP,
    tierId: 1,
    entryAmount: 1_000_000n,
    status: 'ACTIVE',
    seed: null,
    winner: null,
    createdAt: Date.now() - 60_000, // 60s ago — past instant timeout
    resolvedAt: null,
    ...overrides,
  };
}

// Explicit return type: vitest 5's inferred vi.fn() types reference the
// non-portable internal `Procedure` type (TS2883 under declaration emit).
export function makeMocks(): {
  duelState: Record<string, ReturnType<typeof vi.fn>>;
  creator: Record<string, ReturnType<typeof vi.fn>>;
  matchmaking: Record<string, ReturnType<typeof vi.fn>>;
  sessions: Record<string, ReturnType<typeof vi.fn>>;
  publicClient: Record<string, ReturnType<typeof vi.fn>>;
} {
  const duelState = {
    getActiveDuels: vi.fn().mockReturnValue([]),
    resolveDuel: vi.fn(),
    cancelDuel: vi.fn(),
    expireDuel: vi.fn(),
    getVrfRequestsForDuel: vi.fn().mockReturnValue([]),
    clearVrfRequest: vi.fn(),
  };
  const creator = {
    emergencyCancel: vi.fn(),
    announceFallback: vi.fn(),
    executeFallback: vi.fn(),
  };
  const matchmaking = {
    clearDuel: vi.fn().mockResolvedValue(undefined),
  };
  const sessions = {
    notifyPlayer: vi.fn().mockReturnValue(true),
  };
  const publicClient = {
    readContract: vi.fn(),
    writeContract: vi.fn(),
    getBlockNumber: vi.fn().mockResolvedValue(1000n),
    waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success' }),
    getContractEvents: vi.fn().mockResolvedValue([]),
  };

  return { duelState, creator, matchmaking, sessions, publicClient };
}

export type Mocks = ReturnType<typeof makeMocks>;

/**
 * Create a DuelReaper from externally-provided mocks.
 * The closure version in the original test is replaced by this
 * parameterized form to allow sharing across split files.
 */
export function createReaper(mocks: Mocks, configOverrides: Record<string, unknown> = {}) {
  return new DuelReaper(
    mocks.duelState as unknown as ConstructorParameters<typeof DuelReaper>[0],
    mocks.creator as unknown as ConstructorParameters<typeof DuelReaper>[1],
    mocks.matchmaking as unknown as ConstructorParameters<typeof DuelReaper>[2],
    mocks.sessions as unknown as ConstructorParameters<typeof DuelReaper>[3],
    mocks.publicClient as unknown as ConstructorParameters<typeof DuelReaper>[4],
    { ...defaultConfig(), ...configOverrides },
    undefined,
    makeNonceQueue() as unknown as ConstructorParameters<typeof DuelReaper>[7],
  );
}
