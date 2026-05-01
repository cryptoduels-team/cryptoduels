/**
 * Reconcile integration test — exercises the real DuelStateManager end-to-end.
 *
 * Why this file exists separately from reconcile.test.ts:
 * - reconcile.test.ts uses partial mocks (`as unknown as DuelStateManager`) to
 *   isolate the reconcile logic from the state manager implementation.
 * - This file uses a REAL `DuelStateManager` instance, demonstrating that
 *   `reconcileDuelState` operates on the concrete class without requiring
 *   any abstract interface (`IDuelStateManager`). It is the runtime proof
 *   that backs the architectural decision in PR #199 to remove the
 *   single-implementation interface.
 *
 * Coverage:
 * - RI.1: real DuelStateManager + reconcile happy path (RESOLVED on-chain)
 * - RI.2: real DuelStateManager + reconcile happy path (CANCELLED on-chain)
 * - RI.3: real DuelStateManager state is mutated by reconcile (resolveDuel)
 *   with the on-chain status, and getActiveDuels reflects the change.
 */

import { DuelStatus } from '@cryptoduels/shared/src/types/duel.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COIN_FLIP,
  PLAYER_A,
  PLAYER_B,
  TIER_1,
  VAULT,
} from '../__tests__/factories/constants.js';
import { makeOnChainTuple } from '../__tests__/factories/on-chain-tuple.js';
import type { Config } from '../config.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { reconcileDuelState } from './reconcile.js';
import { DuelStateManager, WorkerDuelStatus } from './state.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

function makeMatchmaking() {
  return {
    clearDuel: vi.fn().mockResolvedValue(undefined),
  };
}

function makePublicClient() {
  return {
    readContract: vi.fn(),
  };
}

const config = { vaultAddress: VAULT } as unknown as Config;

describe('reconcileDuelState — integration with real DuelStateManager', () => {
  let stateManager: DuelStateManager;
  let matchmaking: ReturnType<typeof makeMatchmaking>;
  let publicClient: ReturnType<typeof makePublicClient>;

  beforeEach(() => {
    vi.clearAllMocks();
    stateManager = new DuelStateManager();
    matchmaking = makeMatchmaking();
    publicClient = makePublicClient();
  });

  it('RI.1: reconciles a real RESOLVED on-chain duel — state manager updated', async () => {
    stateManager.addDuel({
      duelId: 42n,
      player1: PLAYER_A,
      player2: PLAYER_B,
      gameType: COIN_FLIP,
      tierId: TIER_1,
      entryAmount: 1_000_000n,
      status: WorkerDuelStatus.ACTIVE,
      seed: null,
      winner: null,
      createdAt: Date.now(),
      resolvedAt: null,
    });

    publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.RESOLVED));

    await reconcileDuelState(
      stateManager,
      matchmaking as unknown as IMatchmakingQueue,
      publicClient as unknown as Parameters<typeof reconcileDuelState>[2],
      config,
    );

    const duel = stateManager.getDuel('42');
    expect(duel).toBeDefined();
    expect(duel?.status).toBe(WorkerDuelStatus.RESOLVED);
    expect(stateManager.getActiveDuels()).toHaveLength(0);
    expect(matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_A);
    expect(matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_B);
  });

  it('RI.2: reconciles a real CANCELLED on-chain duel — state manager updated', async () => {
    stateManager.addDuel({
      duelId: 7n,
      player1: PLAYER_A,
      player2: PLAYER_B,
      gameType: COIN_FLIP,
      tierId: TIER_1,
      entryAmount: 1_000_000n,
      status: WorkerDuelStatus.ACTIVE,
      seed: null,
      winner: null,
      createdAt: Date.now(),
      resolvedAt: null,
    });

    publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.CANCELLED));

    await reconcileDuelState(
      stateManager,
      matchmaking as unknown as IMatchmakingQueue,
      publicClient as unknown as Parameters<typeof reconcileDuelState>[2],
      config,
    );

    const duel = stateManager.getDuel('7');
    expect(duel?.status).toBe(WorkerDuelStatus.CANCELLED);
    expect(stateManager.getActiveDuels()).toHaveLength(0);
  });

  it('RI.3: reconciles multiple duels, leaves ACTIVE on-chain duels untouched', async () => {
    stateManager.addDuel({
      duelId: 1n,
      player1: PLAYER_A,
      player2: PLAYER_B,
      gameType: COIN_FLIP,
      tierId: TIER_1,
      entryAmount: 1_000_000n,
      status: WorkerDuelStatus.ACTIVE,
      seed: null,
      winner: null,
      createdAt: Date.now(),
      resolvedAt: null,
    });
    stateManager.addDuel({
      duelId: 2n,
      player1: PLAYER_A,
      player2: PLAYER_B,
      gameType: COIN_FLIP,
      tierId: TIER_1,
      entryAmount: 1_000_000n,
      status: WorkerDuelStatus.ACTIVE,
      seed: null,
      winner: null,
      createdAt: Date.now(),
      resolvedAt: null,
    });

    // Duel 1 is still ACTIVE on-chain; duel 2 has been RESOLVED.
    publicClient.readContract
      .mockResolvedValueOnce(makeOnChainTuple(DuelStatus.ACTIVE))
      .mockResolvedValueOnce(makeOnChainTuple(DuelStatus.RESOLVED));

    await reconcileDuelState(
      stateManager,
      matchmaking as unknown as IMatchmakingQueue,
      publicClient as unknown as Parameters<typeof reconcileDuelState>[2],
      config,
    );

    expect(stateManager.getDuel('1')?.status).toBe(WorkerDuelStatus.ACTIVE);
    expect(stateManager.getDuel('2')?.status).toBe(WorkerDuelStatus.RESOLVED);
    expect(stateManager.getActiveDuels()).toHaveLength(1);
  });
});
