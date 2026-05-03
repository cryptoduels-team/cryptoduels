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

  // ─── Mutation kill targets — Stryker survivors at reaper critical lines ───
  // These tests target specific surviving mutations from the Stryker baseline.
  // Each test header documents the line + mutation it kills.

  describe('Mutation kills — reaper boundaries and counters', () => {
    /**
     * MK-R-1 — L72 EqualityOperator on `reaperInstantTimeoutMs <= 0`.
     * Existing R.1 tests use -1; explicit boundary test for value 0
     * kills mutations like `< 0` (which lets 0 through).
     */
    it('MK-R-1 — reaperInstantTimeoutMs === 0 throws (boundary)', () => {
      expect(() => createReaper({ reaperInstantTimeoutMs: 0 })).toThrow(
        'reaperInstantTimeoutMs must be positive',
      );
    });

    /**
     * MK-R-2 — L76 EqualityOperator on `reaperIntervalMs >= reaperInstantTimeoutMs`.
     * Warn must fire when interval EQUALS instant timeout (boundary).
     */
    it('MK-R-2 — interval === instant timeout triggers config_warn (boundary)', async () => {
      const loggerMod = await import('../logger.js');
      const warnMock = vi.mocked(loggerMod.logger.warn);
      warnMock.mockClear();

      createReaper({ reaperIntervalMs: 30_000, reaperInstantTimeoutMs: 30_000 });

      const warns = warnMock.mock.calls.filter(
        (c) => c[0] === 'reaper:config_warn',
      );
      expect(warns.length).toBe(1);
    });

    /**
     * MK-R-3 — L132 EqualityOperator (`now - createdAt >= timeout`).
     * Kills mutations to `>` (which excludes the exact boundary case).
     * A duel whose age EQUALS the timeout MUST be considered stale.
     */
    it('MK-R-3 — duel at exact timeout boundary IS stale (>=)', async () => {
      const reaper = createReaper({ reaperInstantTimeoutMs: 30_000 });
      // createdAt set so that now - createdAt === timeout exactly
      const now = Date.now();
      const exactBoundary = makeDuel({ createdAt: now - 30_000 });
      mocks.duelState.getActiveDuels.mockReturnValue([exactBoundary]);
      mocks.publicClient.readContract.mockResolvedValue(
        makeOnChainTuple(DuelStatus.ACTIVE, 999n),
      );
      mocks.creator.emergencyCancel.mockResolvedValue({ status: 'too_early' });

      vi.setSystemTime(now);
      await reaper.tick();

      // readContract called → the duel was processed as stale
      expect(mocks.publicClient.readContract).toHaveBeenCalled();
    });

    /**
     * MK-R-4 — L225 EqualityOperator on `blocksElapsed >= BigInt(reaperEmergencyTimeoutBlocks)`.
     * Kills mutations to `>` that exclude exact boundary.
     */
    it('MK-R-4 — emergencyCancel triggered at exact block boundary', async () => {
      const reaper = createReaper({
        reaperInstantTimeoutMs: 30_000,
        reaperEmergencyTimeoutBlocks: 100,
      });
      const duel = makeDuel({ createdAt: Date.now() - 60_000 });
      mocks.duelState.getActiveDuels.mockReturnValue([duel]);
      mocks.publicClient.readContract.mockResolvedValue(
        makeOnChainTuple(DuelStatus.ACTIVE, 1000n),
      );
      // currentBlock - createdBlock = 100 (exactly the threshold)
      mocks.publicClient.getBlockNumber.mockResolvedValue(1100n);
      mocks.creator.emergencyCancel.mockResolvedValue({
        status: 'sent',
        txHash: TX_HASH,
      });

      await reaper.tick();

      // emergencyCancel MUST fire at the exact boundary
      expect(mocks.creator.emergencyCancel).toHaveBeenCalledWith(duel.duelId);
    });

    /**
     * MK-R-5 — L177 ArithmeticOperator (`now - duel.createdAt` -> `+`).
     * The age of the duel must be computed via subtraction. Mutation to
     * addition would log nonsensical values like 2 * timestamp.
     */
    it('MK-R-5 — handleStaleDuel logs ageMs as positive (now - createdAt, not +)', async () => {
      const loggerMod = await import('../logger.js');
      const warnMock = vi.mocked(loggerMod.logger.warn);
      warnMock.mockClear();

      const reaper = createReaper();
      const now = Date.now();
      // duel created 60s ago — ageMs MUST be ~60000, not ~2*now
      mocks.duelState.getActiveDuels.mockReturnValue([
        makeDuel({ createdAt: now - 60_000 }),
      ]);
      mocks.publicClient.readContract.mockResolvedValue(
        makeOnChainTuple(DuelStatus.RESOLVED),
      );
      vi.setSystemTime(now);

      await reaper.tick();

      const selfHealLog = warnMock.mock.calls.find(
        (c) => c[0] === 'reaper:self_heal_resolved',
      );
      expect(selfHealLog).toBeDefined();
      const payload = selfHealLog?.[1] as { ageMs?: number } | undefined;
      // ageMs ~ 60000 means subtraction. Mutation (+) would produce ~2*now.
      expect(payload?.ageMs).toBeLessThan(120_000);
      expect(payload?.ageMs).toBeGreaterThanOrEqual(60_000);
    });

    /**
     * MK-R-6 — L188 LogicalOperator + EqualityOperator on tuple shape check.
     * Pre-existing tuple validation must throw on truncated tuples.
     */
    it('MK-R-6 — handleStaleDuel throws on malformed (short) tuple from on-chain read', async () => {
      const reaper = createReaper();
      mocks.duelState.getActiveDuels.mockReturnValue([makeDuel()]);
      // Return a truncated tuple (length 2 — below CREATED_BLOCK + 1)
      mocks.publicClient.readContract.mockResolvedValue([1n, 2n] as unknown as readonly unknown[]);

      const loggerMod = await import('../logger.js');
      const errorMock = vi.mocked(loggerMod.logger.error);
      errorMock.mockClear();

      // Tick handles error per-duel; we verify the error log was emitted
      await reaper.tick();

      const tupleErrors = errorMock.mock.calls.filter(
        (c) => c[0] === 'reaper:duel_error',
      );
      expect(tupleErrors.length).toBe(1);
      const payload = tupleErrors[0][1] as { error?: string } | undefined;
      expect(payload?.error).toMatch(/Unexpected duel tuple shape/);
    });

    /**
     * MK-R-7 — L351 EqualityOperator on `r.status !== 'rejected'`.
     * Mutation to `===` would log on every rejected AND fulfilled, or never.
     */
    it('MK-R-7 — clearMatchmaking logs error ONLY for rejected promises (with reason payload)', async () => {
      const reaper = createReaper();
      const REJECT_REASON = 'specific clear failure reason';
      mocks.matchmaking.clearDuel.mockImplementation((addr: string) => {
        if (addr === PLAYER_A) return Promise.reject(new Error(REJECT_REASON));
        return Promise.resolve();
      });
      mocks.duelState.getActiveDuels.mockReturnValue([makeDuel()]);
      mocks.publicClient.readContract.mockResolvedValue(
        makeOnChainTuple(DuelStatus.RESOLVED),
      );

      const loggerMod = await import('../logger.js');
      const errorMock = vi.mocked(loggerMod.logger.error);
      errorMock.mockClear();

      await reaper.tick();

      const clearErrors = errorMock.mock.calls.filter(
        (c) => c[0] === 'reaper:clear_matchmaking_failed',
      );
      expect(clearErrors.length).toBe(1);
      // Critical: the log payload must contain the REJECTION reason, not
      // the fulfilled value. If the EqualityOperator mutation flipped the
      // condition (===  vs  !==), the log would fire for the fulfilled
      // promise instead and the payload wouldn't match REJECT_REASON.
      const payload = clearErrors[0][1] as { error?: string } | undefined;
      expect(payload?.error).toContain(REJECT_REASON);
    });

    /**
     * MK-R-9 — L188 EqualityOperator on tuple length boundary.
     * `tuple.length < DUEL_FIELD.CREATED_BLOCK + 1` mutations to `<=`
     * would let an exactly-sized tuple FAIL the check (false positive).
     */
    it('MK-R-9 — handleStaleDuel accepts tuple of exact required length (boundary)', async () => {
      const reaper = createReaper();
      mocks.duelState.getActiveDuels.mockReturnValue([makeDuel()]);
      // makeOnChainTuple already returns a tuple of length CREATED_BLOCK + 1
      // (the exact minimum). Mutation `<` -> `<=` would reject this valid tuple.
      mocks.publicClient.readContract.mockResolvedValue(
        makeOnChainTuple(DuelStatus.RESOLVED),
      );

      const loggerMod = await import('../logger.js');
      const errorMock = vi.mocked(loggerMod.logger.error);
      errorMock.mockClear();

      await reaper.tick();

      // Exact-length tuple must be accepted: NO duel_error log.
      const tupleErrors = errorMock.mock.calls.filter(
        (c) => c[0] === 'reaper:duel_error',
      );
      expect(tupleErrors.length).toBe(0);
      // And the duel must self-heal as RESOLVED (proves the path completed)
      expect(mocks.duelState.resolveDuel).toHaveBeenCalled();
    });

    /**
     * MK-R-11 — L244/L254/L270 BooleanLiteral on emergencyCancel branch
     * return values. Each branch returns specific true/false to drive
     * the outer reaped++ counter.
     */
    it('MK-R-11 — emergencyCancel too_early returns false, already_handled returns true', async () => {
      const reaper = createReaper();
      const duel = makeDuel({ createdAt: Date.now() - 60_000 });

      // First tick: too_early
      mocks.duelState.getActiveDuels.mockReturnValueOnce([duel]);
      mocks.publicClient.readContract.mockResolvedValueOnce(
        makeOnChainTuple(DuelStatus.ACTIVE, 1000n),
      );
      mocks.publicClient.getBlockNumber.mockResolvedValue(1100n);
      mocks.creator.emergencyCancel.mockResolvedValueOnce({ status: 'too_early' });

      const debugMock = vi.mocked((await import('../logger.js')).logger.debug);
      debugMock.mockClear();

      await reaper.tick();

      // too_early path: scan_complete with reaped=0 (return false didn't increment)
      const scan1 = debugMock.mock.calls.find((c) => c[0] === 'reaper:scan_complete');
      expect((scan1?.[1] as { reaped?: number })?.reaped).toBe(0);

      // Second tick: already_handled → reaped=1
      mocks.duelState.getActiveDuels.mockReturnValueOnce([duel]);
      mocks.publicClient.readContract.mockResolvedValueOnce(
        makeOnChainTuple(DuelStatus.ACTIVE, 1000n),
      );
      mocks.creator.emergencyCancel.mockResolvedValueOnce({ status: 'already_handled' });
      debugMock.mockClear();

      await reaper.tick();

      const scan2 = debugMock.mock.calls.find((c) => c[0] === 'reaper:scan_complete');
      expect((scan2?.[1] as { reaped?: number })?.reaped).toBe(1);
    });

    /**
     * MK-R-12 — L285 BooleanLiteral on soft_timeout_pending return false.
     * Verifies the soft-timeout path does NOT mark duel as reaped.
     */
    it('MK-R-12 — soft_timeout_pending path returns false (not reaped)', async () => {
      const reaper = createReaper({
        reaperInstantTimeoutMs: 30_000,
        reaperEmergencyTimeoutBlocks: 100,
      });
      const duel = makeDuel({ createdAt: Date.now() - 60_000 });
      mocks.duelState.getActiveDuels.mockReturnValue([duel]);
      mocks.publicClient.readContract.mockResolvedValue(
        makeOnChainTuple(DuelStatus.ACTIVE, 1000n),
      );
      // blocksElapsed = 50, threshold = 100 → soft timeout (no emergencyCancel)
      mocks.publicClient.getBlockNumber.mockResolvedValue(1050n);

      const debugMock = vi.mocked((await import('../logger.js')).logger.debug);
      debugMock.mockClear();

      await reaper.tick();

      // emergencyCancel must NOT have been called (boundary not crossed)
      expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
      // Reaped counter stays 0 (soft timeout returns false)
      const scan = debugMock.mock.calls.find((c) => c[0] === 'reaper:scan_complete');
      expect((scan?.[1] as { reaped?: number })?.reaped).toBe(0);
    });

    /**
     * MK-R-13 — L220 ConditionalExpression on `if (onChainStatus === ACTIVE)`.
     * Mutation to `true` would treat all statuses as active, mutation to
     * `false` would skip the active path entirely. Test PENDING (unexpected)
     * branch which returns false without entering the ACTIVE handler.
     */
    it('MK-R-13 — unexpected on-chain status returns false (no emergency)', async () => {
      const reaper = createReaper();
      const duel = makeDuel({ createdAt: Date.now() - 60_000 });
      mocks.duelState.getActiveDuels.mockReturnValue([duel]);
      // Send PENDING (status=0) — neither RESOLVED, CANCELLED, nor ACTIVE
      mocks.publicClient.readContract.mockResolvedValue(
        makeOnChainTuple(DuelStatus.PENDING),
      );

      const errorMock = vi.mocked((await import('../logger.js')).logger.error);
      errorMock.mockClear();

      await reaper.tick();

      // Must log unexpected_status, NOT call emergencyCancel
      expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
      const unexpected = errorMock.mock.calls.find(
        (c) => c[0] === 'reaper:unexpected_status',
      );
      expect(unexpected).toBeDefined();
    });

    /**
     * MK-R-14 — L99 / L118 ConditionalExpression on start()/stop() guards.
     * start() called twice should not create double interval. stop() must
     * clear interval. start() after stop() must work (full lifecycle).
     */
    it('MK-R-14 — start()/stop() lifecycle: idempotent start, clean restart', async () => {
      const reaper = createReaper();

      reaper.start();
      reaper.start(); // second call — guard prevents double interval

      // Advance + verify: only ONE tick should occur per interval (5s)
      mocks.duelState.getActiveDuels.mockReturnValue([]);
      await vi.advanceTimersByTimeAsync(5_500);

      // getActiveDuels invocations: should be 1 (from one tick)
      expect(mocks.duelState.getActiveDuels).toHaveBeenCalledTimes(1);

      reaper.stop();
      reaper.stop(); // idempotent stop

      mocks.duelState.getActiveDuels.mockClear();
      await vi.advanceTimersByTimeAsync(15_000);
      expect(mocks.duelState.getActiveDuels).not.toHaveBeenCalled();

      // Restart → should resume firing
      reaper.start();
      await vi.advanceTimersByTimeAsync(5_500);
      expect(mocks.duelState.getActiveDuels).toHaveBeenCalled();
      reaper.stop();
    });

    /**
     * MK-R-10 — L331 LogicalOperator (`!p1 || !p2` -> `&&`) and BooleanLiteral.
     * notifyPlayers must log "undelivered" if EITHER notification fails (OR),
     * not only when BOTH fail (AND).
     */
    it('MK-R-10 — notification undelivered logs warn when only ONE player fails', async () => {
      const reaper = createReaper();
      mocks.duelState.getActiveDuels.mockReturnValue([
        makeDuel({ createdAt: Date.now() - 60_000 }),
      ]);
      mocks.publicClient.readContract.mockResolvedValue(
        makeOnChainTuple(DuelStatus.ACTIVE, 1000n),
      );
      mocks.publicClient.getBlockNumber.mockResolvedValue(1100n);
      mocks.creator.emergencyCancel.mockResolvedValue({
        status: 'sent',
        txHash: TX_HASH,
      });
      // p1 succeeds (notifyPlayer returns true), p2 fails (returns false)
      mocks.sessions.notifyPlayer.mockImplementation((addr: string) =>
        addr === PLAYER_A,
      );

      const loggerMod = await import('../logger.js');
      const warnMock = vi.mocked(loggerMod.logger.warn);
      warnMock.mockClear();

      await reaper.tick();

      // The OR semantics mean: undelivered log fires when ANY player failed.
      // Mutation to AND would silence this case (only one failed).
      const undelivered = warnMock.mock.calls.filter(
        (c) => c[0] === 'reaper:notification_undelivered',
      );
      expect(undelivered.length).toBe(1);
      const payload = undelivered[0][1] as
        | { player1Delivered?: boolean; player2Delivered?: boolean }
        | undefined;
      expect(payload?.player1Delivered).toBe(true);
      expect(payload?.player2Delivered).toBe(false);
    });

    /**
     * MK-R-8 — L148/L150 UpdateOperator on `reaped++` / `errors++`.
     * Internal counters that affect log payload at end-of-tick. We
     * cover them by asserting the scan_complete log payload reflects
     * accurate handled count when one duel succeeds and one throws.
     */
    it('MK-R-8 — tick counts reaped and errors via increment, not decrement', async () => {
      const reaper = createReaper();
      const now = Date.now();
      const goodDuel = makeDuel({ duelId: 1n, createdAt: now - 60_000 });
      const badDuel = makeDuel({ duelId: 2n, createdAt: now - 60_000 });
      mocks.duelState.getActiveDuels.mockReturnValue([goodDuel, badDuel]);

      mocks.publicClient.readContract
        .mockResolvedValueOnce(makeOnChainTuple(DuelStatus.RESOLVED))
        .mockRejectedValueOnce(new Error('rpc failed for duel 2'));

      const loggerMod = await import('../logger.js');
      const debugMock = vi.mocked(loggerMod.logger.debug);
      debugMock.mockClear();

      vi.setSystemTime(now);
      await reaper.tick();

      // reaper:scan_complete is logger.debug (not info) — confirmed in source.
      const scanComplete = debugMock.mock.calls.find(
        (c) => c[0] === 'reaper:scan_complete',
      );
      // If reaped++/errors++ were mutated to --, the counts would be negative
      // (-1/-1) or stuck at zero. Genuine increments produce 1/1.
      expect(scanComplete).toBeDefined();
      const payload = scanComplete?.[1] as
        | { reaped?: number; errors?: number }
        | undefined;
      expect(payload?.reaped).toBe(1);
      expect(payload?.errors).toBe(1);
    });
  });
});
