/**
 * DuelReaper mutation kill tests — Part 1 (MK-R-1 to MK-R-7).
 *
 * Covers Stryker survivors at reaper critical lines:
 *   MK-R-1  config boundary (reaperInstantTimeoutMs === 0)
 *   MK-R-2  config warn at interval === instant boundary
 *   MK-R-3  stale boundary (>= vs >)
 *   MK-R-4  emergency cancel at exact block boundary
 *   MK-R-5  ageMs arithmetic (subtraction not addition)
 *   MK-R-6  malformed tuple rejection
 *   MK-R-7  clearMatchmaking logs only for rejected promises
 */

import { DuelStatus } from '@cryptoduels/shared/types/duel';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHESS, PLAYER_A } from '../__tests__/factories/constants.js';
import { makeOnChainTuple } from '../__tests__/factories/on-chain-tuple.js';
import {
  createReaper,
  type Mocks,
  makeDuel,
  makeMocks,
  TX_HASH,
} from './duel-reaper-test-helpers.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

describe('DuelReaper — Mutation kills part 1 (MK-R-1 to MK-R-7)', () => {
  let mocks: Mocks;

  beforeEach(() => {
    vi.useFakeTimers();
    mocks = makeMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * MK-R-1 — L72 EqualityOperator on `reaperInstantTimeoutMs <= 0`.
   * Existing R.1 tests use -1; explicit boundary test for value 0
   * kills mutations like `< 0` (which lets 0 through).
   */
  it('MK-R-1 — reaperInstantTimeoutMs === 0 throws (boundary)', () => {
    expect(() => createReaper(mocks, { reaperInstantTimeoutMs: 0 })).toThrow(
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

    // The boundary is now a refusal: an interval that equals the timeout it
    // must beat delays detection by a whole tick, every tick.
    expect(() =>
      createReaper(mocks, { reaperIntervalMs: 30_000, reaperInstantTimeoutMs: 30_000 }),
    ).toThrow(/must be < reaperInstantTimeoutMs/);
  });

  /**
   * MK-R-3 — L132 EqualityOperator (`now - createdAt >= timeout`).
   * Kills mutations to `>` (which excludes the exact boundary case).
   * A duel whose age EQUALS the timeout MUST be considered stale.
   */
  it('MK-R-3 — duel at exact timeout boundary IS stale (>=)', async () => {
    const reaper = createReaper(mocks, { reaperInstantTimeoutMs: 30_000 });
    // createdAt set so that now - createdAt === timeout exactly
    const now = Date.now();
    const exactBoundary = makeDuel({ createdAt: now - 30_000 });
    mocks.duelState.getActiveDuels.mockReturnValue([exactBoundary]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.ACTIVE, 999n));
    mocks.creator.emergencyCancel.mockResolvedValue({ status: 'too_early' });

    vi.setSystemTime(now);
    await reaper.tick();

    // readContract called → the duel was processed as stale
    expect(mocks.publicClient.readContract).toHaveBeenCalled();
  });

  /**
   * MK-R-4 — L225 EqualityOperator on `blocksElapsed >= BigInt(reaperEmergencyTimeoutBlocks)`.
   * Kills mutations to `>` that exclude exact boundary.
   * Uses a non-empty VRF hash so the reaper reaches the emergency cancel
   * path (the fallback/reserveFallback paths gate on VRF timeout first).
   */
  it('MK-R-4 — emergencyCancel triggered at exact block boundary', async () => {
    const reaper = createReaper(mocks, {
      reaperInstantTimeoutMs: 45_000,
      reaperEmergencyTimeoutBlocks: 100,
    });
    const duel = makeDuel({ gameType: CHESS, createdAt: Date.now() - 150_000 });
    mocks.duelState.getActiveDuels.mockReturnValue([duel]);
    // CHESS so the emergency cancel path is reached (instant duels always settle via fallback).
    const tuple = makeOnChainTuple(DuelStatus.ACTIVE, 1000n, CHESS);
    tuple[7] = `0x${'ab'.repeat(32)}` as `0x${string}`; // VRF_REQUEST_HASH
    mocks.publicClient.readContract.mockResolvedValue(tuple);
    // currentBlock - createdBlock = 100 (exactly the threshold)
    mocks.publicClient.getBlockNumber.mockResolvedValue(1100n);
    mocks.creator.announceFallback.mockResolvedValue({ status: 'already_handled' });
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

    const reaper = createReaper(mocks);
    const now = Date.now();
    // duel created 60s ago — ageMs MUST be ~60000, not ~2*now
    mocks.duelState.getActiveDuels.mockReturnValue([makeDuel({ createdAt: now - 60_000 })]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.RESOLVED));
    // The resolution event must be readable, or the self-heal retries instead of clearing.
    mocks.publicClient.getContractEvents.mockResolvedValue([
      { args: { winner: PLAYER_A, seed: 1n } },
    ]);
    vi.setSystemTime(now);

    await reaper.tick();

    const selfHealLog = warnMock.mock.calls.find((c) => c[0] === 'reaper:self_heal_resolved');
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
    const reaper = createReaper(mocks);
    mocks.duelState.getActiveDuels.mockReturnValue([makeDuel()]);
    // Return a truncated tuple (length 2 — below CREATED_BLOCK + 1)
    mocks.publicClient.readContract.mockResolvedValue([1n, 2n] as unknown as readonly unknown[]);

    const loggerMod = await import('../logger.js');
    const errorMock = vi.mocked(loggerMod.logger.error);
    errorMock.mockClear();

    // Tick handles error per-duel; we verify the error log was emitted
    await reaper.tick();

    const tupleErrors = errorMock.mock.calls.filter((c) => c[0] === 'reaper:duel_error');
    expect(tupleErrors.length).toBe(1);
    const payload = tupleErrors[0][1] as { error?: string } | undefined;
    expect(payload?.error).toMatch(/Unexpected duel tuple shape/);
  });

  /**
   * MK-R-7 — L351 EqualityOperator on `r.status !== 'rejected'`.
   * Mutation to `===` would log on every rejected AND fulfilled, or never.
   */
  it('MK-R-7 — clearMatchmaking logs error ONLY for rejected promises (with reason payload)', async () => {
    const reaper = createReaper(mocks);
    const REJECT_REASON = 'specific clear failure reason';
    mocks.matchmaking.clearDuel.mockImplementation((addr: string) => {
      if (addr === PLAYER_A) return Promise.reject(new Error(REJECT_REASON));
      return Promise.resolve();
    });
    mocks.duelState.getActiveDuels.mockReturnValue([makeDuel()]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.RESOLVED));
    // The resolution event must be readable, or the self-heal retries instead of clearing.
    mocks.publicClient.getContractEvents.mockResolvedValue([
      { args: { winner: PLAYER_A, seed: 1n } },
    ]);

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
});
