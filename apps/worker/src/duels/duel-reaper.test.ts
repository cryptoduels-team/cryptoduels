/**
 * DuelReaper unit tests — emergency cancel and self-heal logic.
 *
 * Spec IDs: R.1–R.12
 * Covers: config validation, tick concurrency guard, on-chain self-heal
 * (resolved/cancelled), soft timeout, emergency cancel flow (sent/too_early/
 * already_handled), per-duel error isolation, start/stop idempotency.
 */

import { DuelStatus } from '@cryptoduels/shared/src/types/duel.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHESS, COIN_FLIP, PLAYER_A, PLAYER_B, VAULT } from '../__tests__/factories/constants.js';
import { makeOnChainTuple } from '../__tests__/factories/on-chain-tuple.js';
import { DuelReaper } from './duel-reaper.js';
import type { WorkerDuel } from './state.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

// ── Helpers ──────────────────────────────────────────────────────────

const TX_HASH = '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';

function defaultConfig() {
  return {
    reaperIntervalMs: 5_000,
    reaperInstantTimeoutMs: 30_000,
    reaperSkillTimeoutMs: 120_000,
    reaperEmergencyTimeoutBlocks: 100,
    vaultAddress: VAULT,
  };
}

function makeDuel(overrides: Partial<WorkerDuel> = {}): WorkerDuel {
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

function makeMocks() {
  const duelState = {
    getActiveDuels: vi.fn().mockReturnValue([]),
    resolveDuel: vi.fn(),
    cancelDuel: vi.fn(),
    getVrfRequestsForDuel: vi.fn().mockReturnValue([]),
    clearVrfRequest: vi.fn(),
  };
  const creator = {
    emergencyCancel: vi.fn(),
  };
  const matchmaking = {
    clearDuel: vi.fn().mockResolvedValue(undefined),
  };
  const sessions = {
    notifyPlayer: vi.fn().mockReturnValue(true),
  };
  const publicClient = {
    readContract: vi.fn(),
    getBlockNumber: vi.fn().mockResolvedValue(1000n),
    waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success' }),
  };

  return { duelState, creator, matchmaking, sessions, publicClient };
}

// ── Tests ────────────────────────────────────────────────────────────

describe('DuelReaper', () => {
  let mocks: ReturnType<typeof makeMocks>;

  beforeEach(() => {
    vi.useFakeTimers();
    mocks = makeMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function createReaper(configOverrides = {}) {
    return new DuelReaper(
      mocks.duelState as unknown as ConstructorParameters<typeof DuelReaper>[0],
      mocks.creator as unknown as ConstructorParameters<typeof DuelReaper>[1],
      mocks.matchmaking as unknown as ConstructorParameters<typeof DuelReaper>[2],
      mocks.sessions as unknown as ConstructorParameters<typeof DuelReaper>[3],
      mocks.publicClient as unknown as ConstructorParameters<typeof DuelReaper>[4],
      { ...defaultConfig(), ...configOverrides },
    );
  }

  // R.1: validateConfig rejects values <= 0
  describe('R.1 — validateConfig rejects invalid config', () => {
    it('throws when reaperIntervalMs <= 0', () => {
      expect(() => createReaper({ reaperIntervalMs: 0 })).toThrow(
        'reaperIntervalMs must be positive',
      );
    });

    it('throws when reaperInstantTimeoutMs <= 0', () => {
      expect(() => createReaper({ reaperInstantTimeoutMs: -1 })).toThrow(
        'reaperInstantTimeoutMs must be positive',
      );
    });

    it('throws when reaperSkillTimeoutMs <= 0', () => {
      expect(() => createReaper({ reaperSkillTimeoutMs: 0 })).toThrow(
        'reaperSkillTimeoutMs must be positive',
      );
    });

    it('throws when reaperEmergencyTimeoutBlocks <= 0', () => {
      expect(() => createReaper({ reaperEmergencyTimeoutBlocks: 0 })).toThrow(
        'reaperEmergencyTimeoutBlocks must be positive',
      );
    });
  });

  // R.2: tick() with 0 active duels → no-op
  it('R.2 — tick with 0 active duels makes no readContract calls', async () => {
    const reaper = createReaper();
    mocks.duelState.getActiveDuels.mockReturnValue([]);

    await reaper.tick();

    expect(mocks.publicClient.readContract).not.toHaveBeenCalled();
    expect(mocks.publicClient.getBlockNumber).not.toHaveBeenCalled();
  });

  // R.3: tick() concurrency guard — second concurrent call ignored
  it('R.3 — concurrent tick is ignored while one is in progress', async () => {
    const reaper = createReaper();
    const staleDuel = makeDuel();
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);

    // readContract never resolves — simulates slow RPC
    let resolveRead!: (v: unknown) => void;
    mocks.publicClient.readContract.mockReturnValue(
      new Promise((r) => {
        resolveRead = r;
      }),
    );

    const tick1 = reaper.tick();
    const tick2Promise = reaper.tick(); // should return immediately

    await tick2Promise; // second tick completes instantly (was no-op)

    // Only one readContract call (from tick1)
    expect(mocks.publicClient.readContract).toHaveBeenCalledTimes(1);

    // Unblock tick1
    resolveRead(makeOnChainTuple(DuelStatus.CANCELLED));
    await tick1;
  });

  // R.4: Duel on-chain RESOLVED → self-heal
  it('R.4 — on-chain RESOLVED triggers self-heal resolveDuel + clearDuel', async () => {
    const reaper = createReaper();
    const staleDuel = makeDuel();
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.RESOLVED));

    await reaper.tick();

    expect(mocks.duelState.resolveDuel).toHaveBeenCalledWith('1', expect.any(String), 0n);
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_A);
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_B);
    // No emergency cancel
    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
  });

  // R.5: Duel on-chain CANCELLED → self-heal
  it('R.5 — on-chain CANCELLED triggers self-heal cancelDuel + clearDuel', async () => {
    const reaper = createReaper();
    const staleDuel = makeDuel();
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.CANCELLED));

    await reaper.tick();

    expect(mocks.duelState.cancelDuel).toHaveBeenCalledWith('1');
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_A);
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_B);
    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
  });

  // R.6: Duel on-chain ACTIVE + blocksElapsed < threshold → skip
  it('R.6 — on-chain ACTIVE with insufficient blocks skips (soft_timeout_pending)', async () => {
    const reaper = createReaper({ reaperEmergencyTimeoutBlocks: 100 });
    const staleDuel = makeDuel();
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
    // Created at block 950, current block 1000 → only 50 blocks, need 100
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.ACTIVE, 950n));
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);

    await reaper.tick();

    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
  });

  // R.7–R.9: Emergency cancel flow (on-chain ACTIVE + blocksElapsed >= threshold)
  describe('emergency cancel flow', () => {
    let reaper: DuelReaper;

    beforeEach(() => {
      reaper = createReaper({ reaperEmergencyTimeoutBlocks: 100 });
      const staleDuel = makeDuel();
      mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
      // Created at block 800, current block 1000 → 200 blocks >= 100 threshold
      mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.ACTIVE, 800n));
      mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    });

    it('R.7 — emergencyCancel sent triggers reap with receipt wait', async () => {
      mocks.creator.emergencyCancel.mockResolvedValue({ status: 'sent', txHash: TX_HASH });

      await reaper.tick();

      expect(mocks.creator.emergencyCancel).toHaveBeenCalledWith(1n);
      expect(mocks.publicClient.waitForTransactionReceipt).toHaveBeenCalledWith({
        hash: TX_HASH,
        timeout: 30_000,
      });
      expect(mocks.duelState.cancelDuel).toHaveBeenCalledWith('1');
      expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_A);
      expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_B);
      expect(mocks.sessions.notifyPlayer).toHaveBeenCalledTimes(2);
    });

    it('R.8 — emergencyCancel too_early result causes no reap', async () => {
      mocks.creator.emergencyCancel.mockResolvedValue({ status: 'too_early' });

      await reaper.tick();

      expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
      expect(mocks.matchmaking.clearDuel).not.toHaveBeenCalled();
      expect(mocks.sessions.notifyPlayer).not.toHaveBeenCalled();
    });

    it('R.9 — emergencyCancel already_handled reaps without waiting receipt', async () => {
      mocks.creator.emergencyCancel.mockResolvedValue({ status: 'already_handled' });

      await reaper.tick();

      // Should reap
      expect(mocks.duelState.cancelDuel).toHaveBeenCalledWith('1');
      expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_A);
      expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_B);
      // Should NOT wait for receipt
      expect(mocks.publicClient.waitForTransactionReceipt).not.toHaveBeenCalled();
    });
  });

  // R.10: Per-duel error isolation — one duel throws, others still processed
  it('R.10 — per-duel error isolation: one failing duel does not block others', async () => {
    const reaper = createReaper();
    const duel1 = makeDuel({ duelId: 1n, createdAt: Date.now() - 60_000 });
    const duel2 = makeDuel({ duelId: 2n, createdAt: Date.now() - 60_000 });
    mocks.duelState.getActiveDuels.mockReturnValue([duel1, duel2]);

    // First readContract throws, second returns CANCELLED for self-heal
    mocks.publicClient.readContract
      .mockRejectedValueOnce(new Error('RPC timeout'))
      .mockResolvedValueOnce(makeOnChainTuple(DuelStatus.CANCELLED));

    await reaper.tick();

    // duel2 should still be processed despite duel1 error
    expect(mocks.duelState.cancelDuel).toHaveBeenCalledWith('2');
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalled();
  });

  // R.11: start() idempotent — calling twice doesn't create double interval
  it('R.11 — start() is idempotent, no double interval', async () => {
    const reaper = createReaper();

    reaper.start();
    reaper.start(); // second call should be no-op

    // Advance time to trigger one interval
    mocks.duelState.getActiveDuels.mockReturnValue([]);
    await vi.advanceTimersByTimeAsync(5_000);

    // Only one call from one interval
    expect(mocks.duelState.getActiveDuels).toHaveBeenCalledTimes(1);

    reaper.stop();
  });

  // R.12: stop() clears interval
  it('R.12 — stop() clears interval, no more ticks after stop', async () => {
    const reaper = createReaper();

    reaper.start();
    reaper.stop();

    await vi.advanceTimersByTimeAsync(15_000); // 3 intervals worth

    // getActiveDuels should never be called since we stopped before any tick
    expect(mocks.duelState.getActiveDuels).not.toHaveBeenCalled();
  });

  // Additional: skill game uses longer timeout
  it('skill game type (CHESS) uses reaperSkillTimeoutMs, not instant timeout', async () => {
    const reaper = createReaper({
      reaperInstantTimeoutMs: 30_000,
      reaperSkillTimeoutMs: 120_000,
    });
    // Chess duel created 60s ago — past instant timeout but NOT past skill timeout
    const chessDuel = makeDuel({
      gameType: CHESS,
      createdAt: Date.now() - 60_000,
    });
    mocks.duelState.getActiveDuels.mockReturnValue([chessDuel]);

    await reaper.tick();

    // Should not even readContract since duel is not stale by skill timeout
    expect(mocks.publicClient.readContract).not.toHaveBeenCalled();
  });
});
