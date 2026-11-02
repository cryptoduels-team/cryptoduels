/**
 * VRF fulfill failure semantics (findings R3-retry-trigger-external + dedupe-on-success):
 *
 * - `fulfilledTxHashes` marks ONLY on receipt.status === 'success'.
 * - A KNOWN-reverted fulfill gets ONE internal retry; a second revert throws
 *   VrfFulfillRevertedError so the saga receipt-success path can react.
 * - An UNKNOWN outcome (lost receipt) stays fail-open: warn, no throw, NOT
 *   marked — a later call retries (safe: empty queue is a contract no-op).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DuelCreator } from './creator.js';
import {
  COIN_FLIP,
  makeCfg,
  makeClockPort,
  makeVaultPort,
  PLAYER1,
  PLAYER2,
  TESTNET_VRF_ADDRESS,
} from './creator-test-helpers.js';
import { VrfFulfillRevertedError } from './vrf-fulfill-observability.js';

const CREATE_TX_HASH = `0x${'11'.repeat(32)}` as `0x${string}`;
const FULFILL_TX_HASH = `0x${'22'.repeat(32)}` as `0x${string}`;

type ReceiptOutcome = 'success' | 'reverted' | 'timeout';

/**
 * Build randomness port that dispatches by call.
 * createDuel always succeeds; the fulfill receipt consumes `fulfillReceipts` in order.
 */
function makeRandomnessPortWithReceipts(outcomes: ReceiptOutcome[]) {
  let fulfillCall = 0;
  return {
    estimateFee: vi.fn().mockResolvedValue(100_000_000_000_000n),
    fulfillPending: vi.fn().mockResolvedValue(FULFILL_TX_HASH),
    waitForReceipt: vi.fn().mockImplementation(async (hash: string) => {
      if (hash === CREATE_TX_HASH) {
        return { status: 'success' as const, blockNumber: 1000n, logs: [] };
      }
      const outcome = outcomes[Math.min(fulfillCall, outcomes.length - 1)];
      fulfillCall++;
      if (outcome === 'timeout') {
        throw new Error('receipt timeout');
      }
      return { status: outcome as 'success' | 'reverted', blockNumber: 1001n, logs: [] };
    }),
  };
}

function makeCreator(randomness: ReturnType<typeof makeRandomnessPortWithReceipts>): DuelCreator {
  const cfg = makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS, vrfAutoFulfillQa: true });
  return new DuelCreator(
    makeVaultPort({ createDuel: vi.fn().mockResolvedValue(CREATE_TX_HASH) }),
    randomness,
    makeClockPort(),
    cfg,
  );
}

/** Launch createDuel (happy path queues the fulfill) and advance past its delay. */
async function createDuelHappyPath(creator: DuelCreator): Promise<`0x${string}`> {
  const promise = creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);
  // Attach a no-op rejection guard BEFORE advancing timers
  promise.catch(() => {});
  // advance past the delay in createDuelInternal
  await vi.advanceTimersByTimeAsync(5_000);
  return promise;
}

describe('VRF fulfill failure semantics', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('D.1 — successful fulfill is deduped: second fulfillPendingVrf is a no-op', async () => {
    const randomness = makeRandomnessPortWithReceipts(['success']);
    const creator = makeCreator(randomness);

    await createDuelHappyPath(creator);
    // createDuel simulate + fulfill simulate = 2 calls
    expect(randomness.estimateFee).toHaveBeenCalled();
    expect(randomness.fulfillPending).toHaveBeenCalledTimes(1);

    // Recovery composition fires again for the same txHash → deduped.
    const retry = creator.fulfillPendingVrf(CREATE_TX_HASH);
    await vi.advanceTimersByTimeAsync(5_000);
    await retry;
    // Should still be 1 (deduped)
    expect(randomness.fulfillPending).toHaveBeenCalledTimes(1);
  });

  it('D.2 — known-reverted fulfill retries internally and succeeds on attempt 2', async () => {
    const randomness = makeRandomnessPortWithReceipts(['reverted', 'success']);
    const creator = makeCreator(randomness);

    await createDuelHappyPath(creator);
    // attempt 1 reverted → internal retry → attempt 2 succeeds
    expect(randomness.fulfillPending).toHaveBeenCalledTimes(2);

    // No throw: attempt 2 succeeded → marked as fulfilled.
    // Recovery composition: deduped after success
    const retry = creator.fulfillPendingVrf(CREATE_TX_HASH);
    await vi.advanceTimersByTimeAsync(5_000);
    await retry;
    expect(randomness.fulfillPending).toHaveBeenCalledTimes(2); // deduped after success
  });

  it('D.3 — lost receipt (timeout) stays fail-open: no throw, still retryable', async () => {
    const randomness = makeRandomnessPortWithReceipts(['timeout']);
    const creator = makeCreator(randomness);

    // Happy path: createDuel sim (estimateFee) + fulfill attempt → receipt lost → fail-open.
    await createDuelHappyPath(creator);
    expect(randomness.fulfillPending).toHaveBeenCalledTimes(1);

    // First recovery call retries (not marked) and also loses the receipt — no throw.
    const retry = creator.fulfillPendingVrf(CREATE_TX_HASH);
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(retry).resolves.toBeUndefined(); // fail-open: never throws on unknown
    // That call WAS the retry (second fulfillPending call)
    expect(randomness.fulfillPending).toHaveBeenCalledTimes(2);

    // Still NOT marked → a later recovery call retries again (safe no-op on empty queue).
    const later = creator.fulfillPendingVrf(CREATE_TX_HASH);
    await vi.advanceTimersByTimeAsync(5_000);
    await later;
    expect(randomness.fulfillPending).toHaveBeenCalledTimes(3);
  });

  it('D.4 — both attempts revert → typed failure surfaces through createDuel', async () => {
    const randomness = makeRandomnessPortWithReceipts(['reverted', 'reverted']);
    const creator = makeCreator(randomness);

    // Happy path: attempt 1 + internal retry both revert → the failure must NOT
    // be swallowed: createDuel rejects with the TYPED error as cause.
    const failure = await createDuelHappyPath(creator).catch((err: unknown) => err);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as { cause?: unknown }).cause).toBeInstanceOf(VrfFulfillRevertedError);
    // Both fulfill attempts
    expect(randomness.fulfillPending).toHaveBeenCalledTimes(2);
  });
});
