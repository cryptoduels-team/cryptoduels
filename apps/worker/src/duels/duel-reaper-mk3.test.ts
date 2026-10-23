/**
 * DuelReaper mutation kill tests — Part 3 (MK-R-15 to MK-R-28).
 *
 * Covers the full-run Stryker survivors in duel-reaper.ts:
 *   MK-R-15  fallbackResolveAfterBlocks validation (guard + throw)
 *   MK-R-16  valid config does not trigger config_warn
 *   MK-R-17  start() unrefs the interval (process liveness)
 *   MK-R-18  on-chain duel is queried with the duelId argument
 *   MK-R-19  exact CREATED_BLOCK + 1 tuple length accepted (boundary)
 *   MK-R-20  one-field-short tuple rejected (guard arithmetic)
 *   MK-R-21  null on-chain tuple reported as shape error, not TypeError
 *   MK-R-22  skill game never takes the instant empty-VRF cancel path
 *   MK-R-23  emergency cancel fires at the exact emergency block boundary
 *   MK-R-24  unexpected on-chain status is not counted as reaped
 *   MK-R-25  emergency cancel warn carries true ageMs (subtraction)
 *   MK-R-26  reverted cancel is not reaped; confirmed cancel is reaped
 *   MK-R-27  reap clears every tracked VRF request
 *   MK-R-28  notification warn fires only for genuinely undelivered players
 */
// Note: the original MK-R-15 targeted the now-removed reaperVrfTimeoutBlocks
// guard. The slot was repurposed to validate the still-live
// fallbackResolveAfterBlocks positive guard so mutation coverage stays where
// the boundary check lives.

import { DuelStatus } from '@cryptoduels/shared/types/duel';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHESS, COIN_FLIP, PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';
import { makeOnChainTuple } from '../__tests__/factories/on-chain-tuple.js';
import { logger } from '../logger.js';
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

const warnMock = vi.mocked(logger.warn);
const errorMock = vi.mocked(logger.error);
const debugMock = vi.mocked(logger.debug);

describe('DuelReaper — Mutation kills part 3 (MK-R-15 to MK-R-28)', () => {
  let mocks: Mocks;

  beforeEach(() => {
    vi.useFakeTimers();
    mocks = makeMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** MK-R-15 — validateConfig must reject fallbackResolveAfterBlocks at the 0 boundary. */
  it('MK-R-15 — fallbackResolveAfterBlocks === 0 throws at construction (boundary)', () => {
    expect(() => createReaper(mocks, { fallbackResolveAfterBlocks: 0 })).toThrow(
      'fallbackResolveAfterBlocks must be positive',
    );
  });

  /** MK-R-16 — the config_warn guard must not fire for a valid config. */
  it('MK-R-16 — valid config logs no config_warn', () => {
    warnMock.mockClear();

    createReaper(mocks);

    const warns = warnMock.mock.calls.filter((c) => c[0] === 'reaper:config_warn');
    expect(warns.length).toBe(0);
  });

  /** MK-R-17 — the scan interval must be unref'd so it never keeps the process alive. */
  it('MK-R-17 — start() unrefs the interval', () => {
    vi.useRealTimers();
    const original = globalThis.setInterval;
    let unrefCalls = 0;
    const spy = vi.spyOn(globalThis, 'setInterval').mockImplementation(((
      callback: (...args: unknown[]) => void,
      ms?: number,
    ) => {
      const handle = original(callback, ms);
      const originalUnref = handle.unref.bind(handle);
      handle.unref = () => {
        unrefCalls += 1;
        return originalUnref();
      };
      return handle;
    }) as typeof globalThis.setInterval);

    try {
      const reaper = createReaper(mocks, {
        reaperIntervalMs: 60_000,
        reaperInstantTimeoutMs: 90_000,
      });
      reaper.start();
      expect(unrefCalls).toBe(1);
      reaper.stop();
    } finally {
      spy.mockRestore();
    }
  });

  /** MK-R-18 — the on-chain read must query the specific duel, not an empty args list. */
  it('MK-R-18 — readContract queries the duel tuple by duelId', async () => {
    const reaper = createReaper(mocks);
    mocks.duelState.getActiveDuels.mockReturnValue([makeDuel({ duelId: 42n })]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.CANCELLED));

    await reaper.tick();

    expect(mocks.publicClient.readContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'duels', args: [42n] }),
    );
  });

  /** MK-R-19 — a tuple with EXACTLY CREATED_BLOCK + 1 entries is valid (kills `<=`). */
  it('MK-R-19 — tuple of exact minimum length is accepted (boundary)', async () => {
    const reaper = createReaper(mocks);
    // The minimum is the deepest field the reaper reads, VRF_REQUEST_HASH, not the
    // first one. A shorter tuple would hand `undefined` to the overdue-VRF check.
    const tuple: unknown[] = new Array(DUEL_FIELD.VRF_REQUEST_HASH + 1);
    tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    tuple[DUEL_FIELD.GAME_TYPE] = COIN_FLIP;
    tuple[DUEL_FIELD.TIER] = 1;
    tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.CANCELLED);
    tuple[DUEL_FIELD.CREATED_BLOCK] = 800n;
    mocks.duelState.getActiveDuels.mockReturnValue([makeDuel()]);
    mocks.publicClient.readContract.mockResolvedValue(tuple);
    errorMock.mockClear();
    debugMock.mockClear();

    await reaper.tick();

    expect(mocks.duelState.cancelDuel).toHaveBeenCalledWith('1');
    const duelErrors = errorMock.mock.calls.filter((c) => c[0] === 'reaper:duel_error');
    expect(duelErrors.length).toBe(0);
    // the self-heal returns handled=true → counted as reaped
    const scan = debugMock.mock.calls.find((c) => c[0] === 'reaper:scan_complete');
    expect((scan?.[1] as { reaped?: number } | undefined)?.reaped).toBe(1);
  });

  /** MK-R-20 — a tuple one field below the minimum must be rejected (kills `- 1` bound). */
  it('MK-R-20 — tuple one field below minimum length is rejected', async () => {
    const reaper = createReaper(mocks);
    // One field below the guard's own bound, whatever that bound is today.
    const tuple: unknown[] = new Array(DUEL_FIELD.VRF_REQUEST_HASH); // length 7 < required 8
    tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.CANCELLED);
    mocks.duelState.getActiveDuels.mockReturnValue([makeDuel()]);
    mocks.publicClient.readContract.mockResolvedValue(tuple);
    errorMock.mockClear();

    await reaper.tick();

    const duelErrors = errorMock.mock.calls.filter((c) => c[0] === 'reaper:duel_error');
    expect(duelErrors.length).toBe(1);
    const payload = duelErrors[0][1] as { error?: string } | undefined;
    expect(payload?.error).toMatch(/Unexpected duel tuple shape/);
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
  });

  /**
   * MK-R-21 — a tuple deep enough for the first fields but too shallow for the VRF
   * hash must still be rejected.
   *
   * This is the case the guard was missing: at CREATED_BLOCK + 1 a seven-element
   * tuple passed, then `tuple[VRF_REQUEST_HASH]` read `undefined` and the overdue-VRF
   * comparison ran against garbage. Reverting the bound to the old value fails here.
   */
  it('MK-R-21 — tuple deep enough for status but not for the VRF hash is rejected', async () => {
    const reaper = createReaper(mocks);
    const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1); // length 7: has STATUS, lacks hash
    tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    tuple[DUEL_FIELD.GAME_TYPE] = COIN_FLIP;
    tuple[DUEL_FIELD.TIER] = 1;
    tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    tuple[DUEL_FIELD.CREATED_BLOCK] = 800n;
    mocks.duelState.getActiveDuels.mockReturnValue([makeDuel()]);
    mocks.publicClient.readContract.mockResolvedValue(tuple);
    errorMock.mockClear();

    await reaper.tick();

    const duelErrors = errorMock.mock.calls.filter((c) => c[0] === 'reaper:duel_error');
    expect(duelErrors.length).toBe(1);
    const payload = duelErrors[0][1] as { error?: string } | undefined;
    expect(payload?.error).toMatch(/Unexpected duel tuple shape/);
  });

  /** MK-R-21 — a null tuple must surface the shape error text, not a TypeError (kills `?.` removal). */
  it('MK-R-21 — null on-chain tuple is reported as a shape error, not a TypeError', async () => {
    const reaper = createReaper(mocks);
    mocks.duelState.getActiveDuels.mockReturnValue([makeDuel()]);
    mocks.publicClient.readContract.mockResolvedValue(null);
    errorMock.mockClear();

    await reaper.tick();

    const duelErrors = errorMock.mock.calls.filter((c) => c[0] === 'reaper:duel_error');
    expect(duelErrors.length).toBe(1);
    const payload = duelErrors[0][1] as { error?: string } | undefined;
    expect(payload?.error).toMatch(/Unexpected duel tuple shape/);
    expect(payload?.error).not.toMatch(/Cannot read properties/);
  });

  /** MK-R-22 — skill games must NOT take the instant empty-VRF fast cancel path. */
  it('MK-R-22 — stale skill game with zero vrfHash is not emergency-cancelled', async () => {
    const reaper = createReaper(mocks);
    // 200s old — past the 120s skill timeout; zero vrfHash would trigger the instant path
    mocks.duelState.getActiveDuels.mockReturnValue([
      makeDuel({ gameType: CHESS, createdAt: Date.now() - 200_000 }),
    ]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.ACTIVE, 1000n));
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n); // blocksElapsed 0

    await reaper.tick();

    expect(mocks.publicClient.readContract).toHaveBeenCalled(); // duel was processed as stale
    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled(); // skill path must not cancel here
  });

  /** MK-R-23 — blocksElapsed EQUAL to the emergency threshold must trigger the cancel. */
  it('MK-R-23 — duel at exact emergency block boundary IS emergency-cancelled (>=)', async () => {
    const reaper = createReaper(mocks); // emergency threshold default 100 blocks
    mocks.duelState.getActiveDuels.mockReturnValue([
      makeDuel({ gameType: CHESS, createdAt: Date.now() - 200_000 }),
    ]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.ACTIVE, 1000n));
    mocks.publicClient.getBlockNumber.mockResolvedValue(1100n); // exactly 100 blocks elapsed
    mocks.creator.emergencyCancel.mockResolvedValue({ status: 'already_handled' });

    await reaper.tick();

    expect(mocks.creator.emergencyCancel).toHaveBeenCalledWith(1n);
  });

  /** MK-R-24 — an unexpected on-chain status must not count toward the reaped tally. */
  it('MK-R-24 — unexpected on-chain status leaves reaped count at 0', async () => {
    const reaper = createReaper(mocks);
    mocks.duelState.getActiveDuels.mockReturnValue([makeDuel()]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.PENDING));
    debugMock.mockClear();

    await reaper.tick();

    const scan = debugMock.mock.calls.find((c) => c[0] === 'reaper:scan_complete');
    expect((scan?.[1] as { reaped?: number } | undefined)?.reaped).toBe(0);
  });

  /** MK-R-25 — attemptEmergencyCancel must compute ageMs as now - createdAt. */
  it('MK-R-25 — emergency cancel warn carries the true duel age', async () => {
    const reaper = createReaper(mocks);
    mocks.duelState.getActiveDuels.mockReturnValue([
      makeDuel({ gameType: CHESS, createdAt: Date.now() - 200_000 }),
    ]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.ACTIVE, 1000n));
    mocks.publicClient.getBlockNumber.mockResolvedValue(1100n); // 100 >= 100 → cancel attempt
    mocks.creator.emergencyCancel.mockResolvedValue({ status: 'too_early' });
    warnMock.mockClear();

    await reaper.tick();

    const warn = warnMock.mock.calls.find((c) => c[0] === 'reaper:emergency_cancel');
    expect((warn?.[1] as { ageMs?: number } | undefined)?.ageMs).toBe(200_000);
  });

  /** MK-R-26 — reverted cancel tx is NOT reaped; confirmed cancel tx IS reaped. */
  it('MK-R-26 — reaped tally follows the cancel tx receipt status', async () => {
    const reaper = createReaper(mocks);
    const staleChessDuel = () => makeDuel({ gameType: CHESS, createdAt: Date.now() - 200_000 });
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.ACTIVE, 1000n));
    mocks.publicClient.getBlockNumber.mockResolvedValue(1100n); // exactly the 100-block threshold
    mocks.creator.emergencyCancel.mockResolvedValue({ status: 'sent', txHash: TX_HASH });

    // Reverted receipt → not reaped
    mocks.duelState.getActiveDuels.mockReturnValueOnce([staleChessDuel()]);
    mocks.publicClient.waitForTransactionReceipt.mockResolvedValueOnce({
      status: 'reverted',
      blockNumber: 5n,
    });
    debugMock.mockClear();
    await reaper.tick();
    const scanReverted = debugMock.mock.calls.find((c) => c[0] === 'reaper:scan_complete');
    expect((scanReverted?.[1] as { reaped?: number } | undefined)?.reaped).toBe(0);

    // Confirmed receipt → reaped
    mocks.duelState.getActiveDuels.mockReturnValueOnce([staleChessDuel()]);
    mocks.publicClient.waitForTransactionReceipt.mockResolvedValueOnce({
      status: 'success',
      blockNumber: 6n,
    });
    debugMock.mockClear();
    await reaper.tick();
    const scanSuccess = debugMock.mock.calls.find((c) => c[0] === 'reaper:scan_complete');
    expect((scanSuccess?.[1] as { reaped?: number } | undefined)?.reaped).toBe(1);
  });

  /** MK-R-27 — reaping a duel must clear every VRF request tracked for it. */
  it('MK-R-27 — reap clears every tracked VRF request for the duel', async () => {
    const reaper = createReaper(mocks);
    mocks.duelState.getActiveDuels.mockReturnValue([
      makeDuel({ gameType: CHESS, createdAt: Date.now() - 200_000 }),
    ]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.ACTIVE, 1000n));
    mocks.publicClient.getBlockNumber.mockResolvedValue(1100n);
    mocks.creator.emergencyCancel.mockResolvedValue({ status: 'already_handled' });
    mocks.duelState.getVrfRequestsForDuel.mockReturnValue(['req-1', 'req-2']);

    await reaper.tick();

    expect(mocks.duelState.getVrfRequestsForDuel).toHaveBeenCalledWith('1');
    expect(mocks.duelState.clearVrfRequest).toHaveBeenCalledWith('req-1');
    expect(mocks.duelState.clearVrfRequest).toHaveBeenCalledWith('req-2');
  });

  /** MK-R-28 — the undelivered warn must fire only when a notification actually failed. */
  it('MK-R-28 — no undelivered warn when both players received the notice', async () => {
    const reaper = createReaper(mocks);
    mocks.duelState.getActiveDuels.mockReturnValue([
      makeDuel({ gameType: CHESS, createdAt: Date.now() - 200_000 }),
    ]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.ACTIVE, 1000n));
    mocks.publicClient.getBlockNumber.mockResolvedValue(1100n);
    mocks.creator.emergencyCancel.mockResolvedValue({ status: 'already_handled' });
    mocks.sessions.notifyPlayer.mockReturnValue(true);
    warnMock.mockClear();

    await reaper.tick();

    const undelivered = warnMock.mock.calls.filter(
      (c) => c[0] === 'reaper:notification_undelivered',
    );
    expect(undelivered.length).toBe(0);
  });

  /** MK-R-28b — with player 1 missing the notice, the warn fires and names the failing player. */
  it('MK-R-28b — undelivered warn fires when only player 1 fails', async () => {
    const reaper = createReaper(mocks);
    mocks.duelState.getActiveDuels.mockReturnValue([
      makeDuel({ gameType: CHESS, createdAt: Date.now() - 200_000 }),
    ]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.ACTIVE, 1000n));
    mocks.publicClient.getBlockNumber.mockResolvedValue(1100n);
    mocks.creator.emergencyCancel.mockResolvedValue({ status: 'already_handled' });
    mocks.sessions.notifyPlayer.mockImplementation((addr: string) => addr !== PLAYER_A);
    warnMock.mockClear();

    await reaper.tick();

    const undelivered = warnMock.mock.calls.find((c) => c[0] === 'reaper:notification_undelivered');
    expect(undelivered).toBeDefined();
    const payload = undelivered?.[1] as
      | { player1Delivered?: boolean; player2Delivered?: boolean }
      | undefined;
    expect(payload?.player1Delivered).toBe(false);
    expect(payload?.player2Delivered).toBe(true);
  });
});
