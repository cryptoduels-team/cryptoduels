/**
 * VRF fulfill failure semantics (findings R3-retry-trigger-external + dedupe-on-success):
 *
 * - `fulfilledTxHashes` marks ONLY on receipt.status === 'success'.
 * - A KNOWN-reverted fulfill gets ONE internal retry; a second revert throws
 *   VrfFulfillRevertedError so the saga receipt-success path can react.
 * - An UNKNOWN outcome (lost receipt) stays fail-open: warn, no throw, NOT
 *   marked — a later call retries (safe: empty queue is a contract no-op).
 */

import type { PublicClient, WalletClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import type { NonceQueue } from '../operator/nonce-queue.js';
import { DuelCreator } from './creator.js';
import { VrfFulfillRevertedError } from './vrf-fulfill-observability.js';

const VAULT_ADDRESS = '0x000000000000000000000000000000000000dead' as `0x${string}`;
const VRF_ADDRESS = '0x000000000000000000000000000000000000000f' as `0x${string}`;
const TESTNET_VRF_ADDRESS = '0x000000000000000000000000000000000000beef' as `0x${string}`;
const CREATE_TX_HASH = `0x${'11'.repeat(32)}` as `0x${string}`;
const FULFILL_TX_HASH = `0x${'22'.repeat(32)}` as `0x${string}`;

const COIN_FLIP = 0;

type ReceiptOutcome = 'success' | 'reverted' | 'timeout';

/**
 * Receipt wait dispatches by tx hash. createDuel always succeeds; the fulfill
 * receipt consumes `fulfillReceipts` in order (extra calls repeat the last).
 */
function makePublicClient(fulfillReceipts: ReceiptOutcome[]) {
  let fulfillCall = 0;
  const waitForTransactionReceipt = vi.fn().mockImplementation(({ hash }) => {
    if (hash === CREATE_TX_HASH) {
      return Promise.resolve({ status: 'success', blockNumber: 1000n });
    }
    const outcome = fulfillReceipts[Math.min(fulfillCall, fulfillReceipts.length - 1)];
    fulfillCall++;
    if (outcome === 'timeout') return Promise.reject(new Error('receipt timeout'));
    return Promise.resolve({ status: outcome, blockNumber: 1001n });
  });
  const simulateContract = vi.fn().mockResolvedValue({
    request: { to: TESTNET_VRF_ADDRESS, data: '0x' },
  });
  const publicClient = {
    simulateContract,
    waitForTransactionReceipt,
    readContract: vi.fn().mockResolvedValue(0n),
    getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 20_000_000_000n }),
  } as unknown as PublicClient;
  return { publicClient, simulateContract };
}

function makeWalletClient(): WalletClient {
  const writeContract = vi
    .fn()
    .mockResolvedValueOnce(CREATE_TX_HASH) // first tx = createDuel
    .mockResolvedValue(FULFILL_TX_HASH); // subsequent txs = fulfillPending
  return { account: { address: `0x${'op'.repeat(20)}` }, writeContract } as unknown as WalletClient;
}

function makeNonceQueue(): NonceQueue {
  return {
    enqueue: vi
      .fn()
      .mockImplementation(
        async (_key: string, execute: (nonce: number) => Promise<`0x${string}`>) => execute(0),
      ),
    sync: vi.fn().mockResolvedValue(undefined),
    drain: vi.fn().mockResolvedValue(undefined),
    pendingCount: 0,
  } as unknown as NonceQueue;
}

function makeCreator(publicClient: PublicClient): DuelCreator {
  const cfg = {
    vaultAddress: VAULT_ADDRESS,
    vrfAddress: VRF_ADDRESS,
    testnetVrfAddress: TESTNET_VRF_ADDRESS,
    vrfAutoFulfillQa: true,
    chainId: 202601,
  } as unknown as Config;
  return new DuelCreator(makeWalletClient(), publicClient, makeNonceQueue(), cfg);
}

/** Launch createDuel (happy path queues the fulfill) and advance past its 3s delay. */
async function createDuelHappyPath(creator: DuelCreator): Promise<`0x${string}`> {
  const promise = creator.createDuel(
    `0x${'a1'.repeat(20)}` as `0x${string}`,
    `0x${'b2'.repeat(20)}` as `0x${string}`,
    COIN_FLIP,
    1,
  );
  // Attach a no-op rejection guard BEFORE advancing timers: scenarios D.3/D.4
  // reject during advanceTimersByTimeAsync, before the caller attaches its own
  // .catch — without this guard Node flags the rejection as unhandled. The
  // caller's handler still receives the rejection (promise handlers multiply).
  promise.catch(() => {});
  // advance past the 3s delay in createDuelInternal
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
    const { publicClient, simulateContract } = makePublicClient(['success']);
    const creator = makeCreator(publicClient);

    await createDuelHappyPath(creator);
    expect(simulateContract).toHaveBeenCalledTimes(2); // createDuel + fulfillPending

    // Recovery composition fires again for the same txHash → deduped.
    const retry = creator.fulfillPendingVrf(CREATE_TX_HASH);
    await vi.advanceTimersByTimeAsync(5_000);
    await retry;
    expect(simulateContract).toHaveBeenCalledTimes(2); // unchanged
  });

  it('D.2 — known-reverted fulfill retries internally and succeeds on attempt 2', async () => {
    const { publicClient, simulateContract } = makePublicClient(['reverted', 'success']);
    const creator = makeCreator(publicClient);

    await createDuelHappyPath(creator); // attempt 1 reverted inside the happy path
    expect(simulateContract).toHaveBeenCalledTimes(3); // createDuel + attempt1 + retry

    // No throw: attempt 2 succeeded → marked as fulfilled.
    const retry = creator.fulfillPendingVrf(CREATE_TX_HASH);
    await vi.advanceTimersByTimeAsync(5_000);
    await retry;
    expect(simulateContract).toHaveBeenCalledTimes(3); // deduped after success
  });

  it('D.3 — lost receipt (timeout) stays fail-open: no throw, still retryable', async () => {
    const { publicClient, simulateContract } = makePublicClient(['timeout']);
    const creator = makeCreator(publicClient);

    // Happy path: createDuel sim (1) + fulfill attempt sim (2) → receipt lost → fail-open.
    await createDuelHappyPath(creator);
    expect(simulateContract).toHaveBeenCalledTimes(2);

    // First recovery call retries (not marked) and also loses the receipt — no throw.
    const retry = creator.fulfillPendingVrf(CREATE_TX_HASH);
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(retry).resolves.toBeUndefined(); // fail-open: never throws on unknown
    expect(simulateContract).toHaveBeenCalledTimes(3); // that call WAS the retry

    // Still NOT marked → a later recovery call retries again (safe no-op on empty queue).
    const later = creator.fulfillPendingVrf(CREATE_TX_HASH);
    await vi.advanceTimersByTimeAsync(5_000);
    await later;
    expect(simulateContract).toHaveBeenCalledTimes(4);
  });

  it('D.4 — both attempts revert → typed failure surfaces through createDuel', async () => {
    const { publicClient, simulateContract } = makePublicClient(['reverted', 'reverted']);
    const creator = makeCreator(publicClient);

    // Happy path: attempt 1 + internal retry both revert → the failure must NOT
    // be swallowed: createDuel rejects with the TYPED error as cause (saga path).
    const failure = await createDuelHappyPath(creator).catch((err: unknown) => err);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as { cause?: unknown }).cause).toBeInstanceOf(VrfFulfillRevertedError);
    expect(simulateContract).toHaveBeenCalledTimes(3); // createDuel + 2 fulfill attempts
  });
});
