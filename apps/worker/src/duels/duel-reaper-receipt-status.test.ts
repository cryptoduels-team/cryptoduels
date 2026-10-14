/**
 * RED tests — Finding #3: Reaper updates in-memory state without checking
 * receipt.status.
 *
 * Current bug (duel-reaper.ts:263-269): after `waitForTransactionReceipt`
 * resolves, reaper unconditionally calls `reapDuel(...)`. If
 * `emergencyCancel` reverted, receipt.status === 'reverted' — the promise
 * still resolves (it does NOT throw). Reaper then marks CANCELLED in-memory
 * and notifies players, contradicting on-chain state.
 *
 * Desired behavior: mirror bot-recovery.ts:222 —
 *   if (receipt.status === 'success') { reapDuel(...) }
 *   else { log error, return false (keep duel in active set) }
 */

import { DuelStatus } from '@cryptoduels/shared/types/duel';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHESS, PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';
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

// ── Shared setup for emergency-cancel scenarios ───────────────────────────────

function setupEmergencyEligibleDuel(mocks: Mocks) {
  // CHESS so the emergencyCancel path is reached — instant duels always settle
  // via fallback (never refund). The emergency cancel path is skill-games only.
  // createdAt must be > 120s (skill timeout) for CHESS duels.
  const staleDuel = makeDuel({ gameType: CHESS, createdAt: Date.now() - 150_000 });
  mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
  // Created at block 800, current block 1000 → 200 blocks >= 100 threshold.
  // Use a non-empty VRF hash. blocksElapsed=200 < fallbackResolveAfterBlocks(default 300),
  // so the settleFallbackStep is NOT triggered. blocksElapsed=200 >= emergencyTimeoutBlocks=100
  // reaches emergencyCancel.
  const tuple = makeOnChainTuple(DuelStatus.ACTIVE, 800n, CHESS);
  tuple[7] = `0x${'ab'.repeat(32)}` as `0x${string}`; // VRF_REQUEST_HASH
  mocks.publicClient.readContract.mockResolvedValue(tuple);
  mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
  // emergencyCancel returns 'sent' with our known tx hash
  mocks.creator.emergencyCancel.mockResolvedValue({ status: 'sent', txHash: TX_HASH });
}

// ── Finding #3.1 ─────────────────────────────────────────────────────────────

describe('DuelReaper — reverted emergencyCancel tx does NOT trigger reapDuel', () => {
  let mocks: Mocks;

  beforeEach(() => {
    vi.useFakeTimers();
    mocks = makeMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * RED: current code calls reapDuel unconditionally after
   * waitForTransactionReceipt resolves, regardless of status.
   * With status='reverted', cancelDuel and notifyPlayer MUST NOT be called.
   */
  it('RC-1: reverted receipt → cancelDuel NOT called, notifyPlayer NOT called, clearDuel NOT called', async () => {
    setupEmergencyEligibleDuel(mocks);

    // Override the default 'success' receipt to simulate a revert
    mocks.publicClient.waitForTransactionReceipt.mockResolvedValue({
      status: 'reverted',
      blockNumber: 1001n,
    });

    const reaper = createReaper(mocks, { reaperEmergencyTimeoutBlocks: 100 });
    await reaper.tick();

    // RED: current code calls reapDuel → cancelDuel is called → assertion fails
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
    expect(mocks.matchmaking.clearDuel).not.toHaveBeenCalled();
    expect(mocks.sessions.notifyPlayer).not.toHaveBeenCalled();
  });

  /**
   * RED: reverted tx must emit a structured error log so operators are
   * alerted that the on-chain cancel failed (e.g., race with VRF callback
   * or player cancelDuel). The current code logs nothing on this path.
   */
  it('RC-2: reverted receipt → logger.error emitted with duelId and txHash', async () => {
    setupEmergencyEligibleDuel(mocks);

    mocks.publicClient.waitForTransactionReceipt.mockResolvedValue({
      status: 'reverted',
      blockNumber: 1001n,
    });

    const reaper = createReaper(mocks, { reaperEmergencyTimeoutBlocks: 100 });

    const loggerMod = await import('../logger.js');
    vi.mocked(loggerMod.logger.error).mockClear();

    await reaper.tick();

    // RED: current code reaches reapDuel without error logging for revert
    const errorCalls = vi.mocked(loggerMod.logger.error).mock.calls;
    const revertLog = errorCalls.find(
      (c) =>
        typeof c[0] === 'string' &&
        c[0].includes('reaper') &&
        c[0].includes('cancel') &&
        c[0].includes('reverted'),
    );
    expect(revertLog).toBeDefined();

    // Log payload must include duelId and txHash for operator observability
    const payload = revertLog?.[1] as Record<string, unknown>;
    expect(payload).toMatchObject({
      duelId: '1',
      txHash: TX_HASH,
    });
  });

  /**
   * Additional invariant: when receipt is reverted the reaper MUST return
   * false so the duel stays in the active set for the next tick to re-check
   * on-chain status (mirrors the bot-recovery.ts pattern that returns false
   * and increments a failure counter).
   *
   * We validate this indirectly: the emergency cancel was attempted but the
   * duel was NOT reaped, and the duel remains in the active set conceptually
   * (cancelDuel not called == duel still "ACTIVE" in in-memory state).
   */
  it('RC-3: reverted receipt → duel stays in active set (cancelDuel not called)', async () => {
    setupEmergencyEligibleDuel(mocks);

    mocks.publicClient.waitForTransactionReceipt.mockResolvedValue({
      status: 'reverted',
      blockNumber: 1001n,
    });

    const reaper = createReaper(mocks, { reaperEmergencyTimeoutBlocks: 100 });
    await reaper.tick();

    // Duel was not reaped — in-memory state is preserved for next tick
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
  });
});

// ── Finding #3.2 — success baseline (must stay green) ────────────────────────

describe('DuelReaper — successful emergencyCancel tx still triggers reapDuel', () => {
  let mocks: Mocks;

  beforeEach(() => {
    vi.useFakeTimers();
    mocks = makeMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * GREEN baseline: current behavior with status='success' must be
   * preserved after the fix. This is R.7 re-expressed here so the
   * fix implementer knows the success path must remain identical.
   */
  it('RC-4: success receipt → reapDuel called (cancelDuel + clearDuel + notifyPlayer)', async () => {
    setupEmergencyEligibleDuel(mocks);

    // Default mock already returns { status: 'success' } — explicit for clarity
    mocks.publicClient.waitForTransactionReceipt.mockResolvedValue({
      status: 'success',
      blockNumber: 1001n,
    });

    const reaper = createReaper(mocks, { reaperEmergencyTimeoutBlocks: 100 });
    await reaper.tick();

    expect(mocks.duelState.cancelDuel).toHaveBeenCalledWith('1');
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_A);
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_B);
    expect(mocks.sessions.notifyPlayer).toHaveBeenCalledTimes(2);
  });
});
