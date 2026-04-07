/**
 * Reconcile startup tests — verifies reconcileDuelState behavior.
 *
 * RC.1: 0 active duels -> early return, no readContract calls
 * RC.2: Duel on-chain ACTIVE -> no mutation (fresh duel, skip)
 * RC.3: Duel on-chain RESOLVED -> calls resolveDuel + clearDuel for both players
 * RC.4: Duel on-chain CANCELLED -> calls cancelDuel + clearDuel for both players
 * RC.5: Duel on-chain PENDING -> logs error, skips
 * RC.6: RPC error for one duel -> logged, other duels still processed
 * RC.7: Unknown on-chain status value -> logs error, skips
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { zeroAddress } from 'viem';
import { DuelStatus } from '@cryptoduels/shared/src/types/duel.js';
import { DUEL_FIELD } from '../operator/abi.js';
import { WorkerDuelStatus } from './state.js';
import type { WorkerDuel } from './state.js';
import { PLAYER_A, PLAYER_B, PLAYER_C, VAULT, COIN_FLIP, TIER_1 } from '../__tests__/factories/constants.js';

// ── Logger mock ──────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// ── Test doubles ─────────────────────────────────────────────────────

function makeDuelState() {
  return {
    getActiveDuels: vi.fn<[], WorkerDuel[]>().mockReturnValue([]),
    resolveDuel: vi.fn(),
    cancelDuel: vi.fn(),
    // Other DuelStateManager methods (not used by reconcile)
    addDuel: vi.fn(),
    getDuel: vi.fn(),
    trackVrfRequest: vi.fn(),
    getDuelByVrfRequest: vi.fn(),
    clearVrfRequest: vi.fn(),
    getVrfRequestsForDuel: vi.fn(),
    clearPlayerDuels: vi.fn(),
    cleanup: vi.fn(),
    trackedCount: 0,
    pendingVrfCount: 0,
  };
}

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

const config = { vaultAddress: VAULT } as any;

// ── Helpers ──────────────────────────────────────────────────────────

function makeWorkerDuel(overrides?: Partial<WorkerDuel>): WorkerDuel {
  return {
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
    ...overrides,
  };
}

/**
 * Build a mock on-chain tuple matching the DUEL_FIELD indices.
 * Tuple order: player1, player2, amount, gameType, tier, status, createdBlock, vrfRequestHash
 */
function makeOnChainTuple(status: number): readonly unknown[] {
  const tuple: unknown[] = new Array(8).fill(0n);
  tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
  tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
  tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
  tuple[DUEL_FIELD.GAME_TYPE] = 0;
  tuple[DUEL_FIELD.TIER] = 1;
  tuple[DUEL_FIELD.STATUS] = BigInt(status);
  tuple[DUEL_FIELD.CREATED_BLOCK] = 100n;
  tuple[DUEL_FIELD.VRF_REQUEST_HASH] = '0x0000000000000000000000000000000000000000000000000000000000000000';
  return tuple;
}

// ── Tests ────────────────────────────────────────────────────────────

// Dynamic import so vi.mock hoisting takes effect
const { reconcileDuelState } = await import('./reconcile.js');
const { logger } = await import('../logger.js');

describe('reconcileDuelState', () => {
  let duelState: ReturnType<typeof makeDuelState>;
  let matchmaking: ReturnType<typeof makeMatchmaking>;
  let publicClient: ReturnType<typeof makePublicClient>;

  beforeEach(() => {
    vi.clearAllMocks();
    duelState = makeDuelState();
    matchmaking = makeMatchmaking();
    publicClient = makePublicClient();
  });

  it('RC.1: early returns when 0 active duels', async () => {
    duelState.getActiveDuels.mockReturnValue([]);

    await reconcileDuelState(duelState as any, matchmaking as any, publicClient as any, config);

    expect(publicClient.readContract).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith('reconcile:skip', expect.objectContaining({ reason: 'no_active_duels' }));
  });

  it('RC.2: on-chain ACTIVE duel is left untouched', async () => {
    const duel = makeWorkerDuel();
    duelState.getActiveDuels.mockReturnValue([duel]);
    publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.ACTIVE));

    await reconcileDuelState(duelState as any, matchmaking as any, publicClient as any, config);

    expect(duelState.resolveDuel).not.toHaveBeenCalled();
    expect(duelState.cancelDuel).not.toHaveBeenCalled();
    expect(matchmaking.clearDuel).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith('reconcile:complete', expect.objectContaining({ staleCleared: 0 }));
  });

  it('RC.3: on-chain RESOLVED -> resolveDuel + clearDuel for both players', async () => {
    const duel = makeWorkerDuel({ duelId: 42n });
    duelState.getActiveDuels.mockReturnValue([duel]);
    publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.RESOLVED));

    await reconcileDuelState(duelState as any, matchmaking as any, publicClient as any, config);

    expect(duelState.resolveDuel).toHaveBeenCalledWith('42', zeroAddress, 0n);
    expect(matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_A);
    expect(matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_B);
    expect(logger.info).toHaveBeenCalledWith('reconcile:complete', expect.objectContaining({ staleCleared: 1 }));
  });

  it('RC.4: on-chain CANCELLED -> cancelDuel + clearDuel for both players', async () => {
    const duel = makeWorkerDuel({ duelId: 99n });
    duelState.getActiveDuels.mockReturnValue([duel]);
    publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.CANCELLED));

    await reconcileDuelState(duelState as any, matchmaking as any, publicClient as any, config);

    expect(duelState.cancelDuel).toHaveBeenCalledWith('99');
    expect(duelState.resolveDuel).not.toHaveBeenCalled();
    expect(matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_A);
    expect(matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_B);
    expect(logger.info).toHaveBeenCalledWith('reconcile:complete', expect.objectContaining({ staleCleared: 1 }));
  });

  it('RC.5: on-chain PENDING -> logs error and skips', async () => {
    const duel = makeWorkerDuel({ duelId: 7n });
    duelState.getActiveDuels.mockReturnValue([duel]);
    publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.PENDING));

    await reconcileDuelState(duelState as any, matchmaking as any, publicClient as any, config);

    expect(logger.error).toHaveBeenCalledWith('reconcile:unexpected_status_pending', expect.objectContaining({ duelId: '7' }));
    expect(duelState.resolveDuel).not.toHaveBeenCalled();
    expect(duelState.cancelDuel).not.toHaveBeenCalled();
    expect(matchmaking.clearDuel).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith('reconcile:complete', expect.objectContaining({ staleCleared: 0 }));
  });

  it('RC.6: RPC error on one duel does not block processing of others', async () => {
    const duel1 = makeWorkerDuel({ duelId: 10n });
    const duel2 = makeWorkerDuel({ duelId: 20n, player1: PLAYER_C });
    duelState.getActiveDuels.mockReturnValue([duel1, duel2]);

    publicClient.readContract
      .mockRejectedValueOnce(new Error('RPC timeout'))
      .mockResolvedValueOnce(makeOnChainTuple(DuelStatus.RESOLVED));

    await reconcileDuelState(duelState as any, matchmaking as any, publicClient as any, config);

    // First duel errored
    expect(logger.error).toHaveBeenCalledWith(
      'reconcile:rpc_error',
      expect.objectContaining({ duelId: '10', error: 'RPC timeout' }),
    );
    // Second duel still reconciled
    expect(duelState.resolveDuel).toHaveBeenCalledWith('20', zeroAddress, 0n);
    expect(logger.info).toHaveBeenCalledWith(
      'reconcile:complete',
      expect.objectContaining({ staleCleared: 1, errors: 1 }),
    );
  });

  it('RC.7: unknown on-chain status value -> logs error and skips', async () => {
    const duel = makeWorkerDuel({ duelId: 55n });
    duelState.getActiveDuels.mockReturnValue([duel]);
    // Status 99 is not in the DuelStatus enum
    publicClient.readContract.mockResolvedValue(makeOnChainTuple(99));

    await reconcileDuelState(duelState as any, matchmaking as any, publicClient as any, config);

    expect(logger.error).toHaveBeenCalledWith(
      'reconcile:unexpected_status',
      expect.objectContaining({ duelId: '55', rawStatus: 99 }),
    );
    expect(duelState.resolveDuel).not.toHaveBeenCalled();
    expect(duelState.cancelDuel).not.toHaveBeenCalled();
    expect(matchmaking.clearDuel).not.toHaveBeenCalled();
  });
});
