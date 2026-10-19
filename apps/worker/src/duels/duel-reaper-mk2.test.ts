/**
 * DuelReaper mutation kill tests — Part 2 (MK-R-8 to MK-R-14).
 *
 * Covers Stryker survivors at reaper critical lines:
 *   MK-R-8   tick reaped/errors counters are increments (not decrements)
 *   MK-R-9   exact-length tuple accepted (< vs <=)
 *   MK-R-10  notification undelivered logs when ONE player fails (OR not AND)
 *   MK-R-11  too_early returns false, already_handled returns true
 *   MK-R-12  soft_timeout_pending path returns false (not reaped)
 *   MK-R-13  unexpected on-chain status returns false (no emergency)
 *   MK-R-14  start()/stop() lifecycle: idempotent start, clean restart
 */

import { DuelStatus } from '@cryptoduels/shared/types/duel';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHESS, COIN_FLIP, PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';
import { makeOnChainTuple } from '../__tests__/factories/on-chain-tuple.js';
import { DUEL_FIELD } from '../operator/abi.js';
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

describe('DuelReaper — Mutation kills part 2 (MK-R-8 to MK-R-14)', () => {
  let mocks: Mocks;

  beforeEach(() => {
    vi.useFakeTimers();
    mocks = makeMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * MK-R-8 — L148/L150 UpdateOperator on `reaped++` / `errors++`.
   * Internal counters that affect log payload at end-of-tick. We
   * cover them by asserting the scan_complete log payload reflects
   * accurate handled count when one duel succeeds and one throws.
   */
  it('MK-R-8 — tick counts reaped and errors via increment, not decrement', async () => {
    const reaper = createReaper(mocks);
    const now = Date.now();
    const goodDuel = makeDuel({ duelId: 1n, createdAt: now - 60_000 });
    const badDuel = makeDuel({ duelId: 2n, createdAt: now - 60_000 });
    mocks.duelState.getActiveDuels.mockReturnValue([goodDuel, badDuel]);

    mocks.publicClient.readContract
      .mockResolvedValueOnce(makeOnChainTuple(DuelStatus.RESOLVED))
      .mockRejectedValueOnce(new Error('rpc failed for duel 2'));
    // The resolution event must be readable for the good duel to be reaped.
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    mocks.publicClient.getContractEvents.mockResolvedValue([
      { args: { winner: PLAYER_A, seed: 1n } },
    ]);

    const loggerMod = await import('../logger.js');
    const debugMock = vi.mocked(loggerMod.logger.debug);
    debugMock.mockClear();

    vi.setSystemTime(now);
    await reaper.tick();

    // reaper:scan_complete is logger.debug (not info) — confirmed in source.
    const scanComplete = debugMock.mock.calls.find((c) => c[0] === 'reaper:scan_complete');
    // If reaped++/errors++ were mutated to --, the counts would be negative
    // (-1/-1) or stuck at zero. Genuine increments produce 1/1.
    expect(scanComplete).toBeDefined();
    const payload = scanComplete?.[1] as { reaped?: number; errors?: number } | undefined;
    expect(payload?.reaped).toBe(1);
    expect(payload?.errors).toBe(1);
  });

  /**
   * MK-R-9 — L188 EqualityOperator on tuple length boundary.
   * `tuple.length < DUEL_FIELD.CREATED_BLOCK + 1` mutations to `<=`
   * would let an exactly-sized tuple FAIL the check (false positive).
   */
  it('MK-R-9 — handleStaleDuel accepts tuple of exact required length (boundary)', async () => {
    const reaper = createReaper(mocks);
    mocks.duelState.getActiveDuels.mockReturnValue([makeDuel()]);
    // makeOnChainTuple already returns a tuple of length CREATED_BLOCK + 1
    // (the exact minimum). Mutation `<` -> `<=` would reject this valid tuple.
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.RESOLVED));
    // The resolution event must be readable, or the self-heal retries instead of clearing.
    mocks.publicClient.getContractEvents.mockResolvedValue([
      { args: { winner: PLAYER_A, seed: 1n } },
    ]);

    const loggerMod = await import('../logger.js');
    const errorMock = vi.mocked(loggerMod.logger.error);
    errorMock.mockClear();

    await reaper.tick();

    // Exact-length tuple must be accepted: NO duel_error log.
    const tupleErrors = errorMock.mock.calls.filter((c) => c[0] === 'reaper:duel_error');
    expect(tupleErrors.length).toBe(0);
    // And the duel must self-heal as RESOLVED (proves the path completed)
    expect(mocks.duelState.resolveDuel).toHaveBeenCalled();
  });

  /**
   * MK-R-10 — L331 LogicalOperator (`!p1 || !p2` -> `&&`) and BooleanLiteral.
   * notifyPlayers must log "undelivered" if EITHER notification fails (OR),
   * not only when BOTH fail (AND).
   * Uses a non-empty VRF hash to reach the emergency cancel path.
   */
  it('MK-R-10 — notification undelivered logs warn when only ONE player fails', async () => {
    const reaper = createReaper(mocks);
    mocks.duelState.getActiveDuels.mockReturnValue([
      makeDuel({ gameType: CHESS, createdAt: Date.now() - 150_000 }),
    ]);
    const tuple = makeOnChainTuple(DuelStatus.ACTIVE, 1000n, CHESS);
    tuple[7] = `0x${'ab'.repeat(32)}` as `0x${string}`; // VRF_REQUEST_HASH
    mocks.publicClient.readContract.mockResolvedValue(tuple);
    mocks.publicClient.getBlockNumber.mockResolvedValue(1100n);
    mocks.creator.announceFallback.mockResolvedValue({ status: 'already_handled' });
    mocks.creator.emergencyCancel.mockResolvedValue({
      status: 'sent',
      txHash: TX_HASH,
    });
    // p1 succeeds (notifyPlayer returns true), p2 fails (returns false)
    mocks.sessions.notifyPlayer.mockImplementation((addr: string) => addr === PLAYER_A);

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
   * MK-R-11 — L244/L254/L270 BooleanLiteral on emergencyCancel branch
   * return values. Each branch returns specific true/false to drive
   * the outer reaped++ counter.
   * Uses a non-empty VRF hash to reach the emergency cancel path.
   */
  it('MK-R-11 — emergencyCancel too_early returns false, already_handled returns true', async () => {
    const reaper = createReaper(mocks);
    const duel = makeDuel({ gameType: CHESS, createdAt: Date.now() - 150_000 });

    // First tick: too_early
    mocks.duelState.getActiveDuels.mockReturnValueOnce([duel]);
    const tuple = makeOnChainTuple(DuelStatus.ACTIVE, 1000n, CHESS);
    tuple[7] = `0x${'ab'.repeat(32)}` as `0x${string}`; // VRF_REQUEST_HASH
    mocks.publicClient.readContract.mockResolvedValueOnce(tuple);
    mocks.publicClient.getBlockNumber.mockResolvedValue(1100n);
    mocks.creator.announceFallback.mockResolvedValueOnce({ status: 'already_handled' });
    mocks.creator.emergencyCancel.mockResolvedValueOnce({ status: 'too_early' });

    const debugMock = vi.mocked((await import('../logger.js')).logger.debug);
    debugMock.mockClear();

    await reaper.tick();

    // too_early path: scan_complete with reaped=0 (return false didn't increment)
    const scan1 = debugMock.mock.calls.find((c) => c[0] === 'reaper:scan_complete');
    expect((scan1?.[1] as { reaped?: number })?.reaped).toBe(0);

    // Second tick: already_handled → reaped=1
    mocks.duelState.getActiveDuels.mockReturnValueOnce([duel]);
    const tuple2 = makeOnChainTuple(DuelStatus.ACTIVE, 1000n, CHESS);
    tuple2[7] = `0x${'ab'.repeat(32)}` as `0x${string}`; // VRF_REQUEST_HASH
    mocks.publicClient.readContract.mockResolvedValueOnce(tuple2);
    mocks.creator.announceFallback.mockResolvedValueOnce({ status: 'already_handled' });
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
    const reaper = createReaper(mocks, {
      reaperInstantTimeoutMs: 45_000,
      reaperEmergencyTimeoutBlocks: 100,
    });
    const duel = makeDuel();
    mocks.duelState.getActiveDuels.mockReturnValue([duel]);
    // Non-empty vrfHash so the instant game still waits for VRF callback
    const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
    tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    tuple[DUEL_FIELD.GAME_TYPE] = COIN_FLIP;
    tuple[DUEL_FIELD.TIER] = 1;
    tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    tuple[DUEL_FIELD.CREATED_BLOCK] = 1000n;
    tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
      '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
    mocks.publicClient.readContract.mockResolvedValue(tuple);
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
    const reaper = createReaper(mocks);
    const duel = makeDuel({ gameType: CHESS, createdAt: Date.now() - 150_000 });
    mocks.duelState.getActiveDuels.mockReturnValue([duel]);
    // Send PENDING (status=0) — neither RESOLVED, CANCELLED, nor ACTIVE
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.PENDING));

    const errorMock = vi.mocked((await import('../logger.js')).logger.error);
    errorMock.mockClear();

    await reaper.tick();

    // Must log unexpected_status, NOT call emergencyCancel
    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
    const unexpected = errorMock.mock.calls.find((c) => c[0] === 'reaper:unexpected_status');
    expect(unexpected).toBeDefined();
  });

  /**
   * MK-R-14 — L99 / L118 ConditionalExpression on start()/stop() guards.
   * start() called twice should not create double interval. stop() must
   * clear interval. start() after stop() must work (full lifecycle).
   */
  it('MK-R-14 — start()/stop() lifecycle: idempotent start, clean restart', async () => {
    const reaper = createReaper(mocks);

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
});
