/**
 * VRF fulfill dedupe-on-success: `fulfilledTxHashes` must only mark a
 * createDuel txHash as fulfilled when the fulfillPending receipt confirmed
 * SUCCESS. Marking before the receipt means a reverted or unconfirmed fulfill
 * tx is never retried — the duel hangs until the reaper refunds it (the exact
 * live Saigon failure mode this branch fixes).
 *
 * Observable contract: `fulfillPendingVrf(txHash)` twice.
 *   - after a confirmed-successful fulfill → second call is a no-op (dedupe)
 *   - after a reverted/lost fulfill tx    → second call retries (new simulate)
 */

import type { PublicClient, WalletClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import type { NonceQueue } from '../operator/nonce-queue.js';
import { DuelCreator } from './creator.js';

const VAULT_ADDRESS = '0x000000000000000000000000000000000000dead' as `0x${string}`;
const VRF_ADDRESS = '0x000000000000000000000000000000000000000f' as `0x${string}`;
const TESTNET_VRF_ADDRESS = '0x000000000000000000000000000000000000beef' as `0x${string}`;
const CREATE_TX_HASH = `0x${'11'.repeat(32)}` as `0x${string}`;
const FULFILL_TX_HASH = `0x${'22'.repeat(32)}` as `0x${string}`;

const COIN_FLIP = 0;

function makeCfg(): Config {
  return {
    vaultAddress: VAULT_ADDRESS,
    vrfAddress: VRF_ADDRESS,
    testnetVrfAddress: TESTNET_VRF_ADDRESS,
    vrfAutoFulfillQa: true,
    chainId: 202601,
  } as unknown as Config;
}

/** Receipt wait dispatches by tx hash: createDuel → success, fulfill → per-test status. */
function makePublicClient(
  fulfillReceiptStatus: 'success' | 'reverted',
  fulfillReceiptThrows = false,
) {
  const waitForTransactionReceipt = vi.fn().mockImplementation(({ hash }) => {
    if (hash === CREATE_TX_HASH) {
      return Promise.resolve({ status: 'success', blockNumber: 1000n });
    }
    if (fulfillReceiptThrows) return Promise.reject(new Error('receipt timeout'));
    return Promise.resolve({ status: fulfillReceiptStatus, blockNumber: 1001n });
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

/** Launch createDuel (happy path queues the fulfill) and advance past its 3s delay. */
async function createDuelHappyPath(creator: DuelCreator): Promise<`0x${string}`> {
  const promise = creator.createDuel(
    `0x${'a1'.repeat(20)}` as `0x${string}`,
    `0x${'b2'.repeat(20)}` as `0x${string}`,
    COIN_FLIP,
    1,
  );
  await vi.advanceTimersByTimeAsync(5_000);
  return promise;
}

describe('VRF fulfill dedupe-on-success', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('D.1 — confirmed-successful fulfill is deduped: second fulfillPendingVrf is a no-op', async () => {
    const { publicClient, simulateContract } = makePublicClient('success');
    const creator = new DuelCreator(makeWalletClient(), publicClient, makeNonceQueue(), makeCfg());

    await createDuelHappyPath(creator);
    expect(simulateContract).toHaveBeenCalledTimes(2); // createDuel + fulfillPending

    // Recovery composition fires again for the same txHash → deduped.
    const retry = creator.fulfillPendingVrf(CREATE_TX_HASH);
    await vi.advanceTimersByTimeAsync(5_000);
    await retry;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(simulateContract).toHaveBeenCalledTimes(2); // unchanged
  });

  it('D.2 — reverted fulfill tx is NOT deduped: retry issues a new fulfillPending', async () => {
    const { publicClient, simulateContract } = makePublicClient('reverted');
    const creator = new DuelCreator(makeWalletClient(), publicClient, makeNonceQueue(), makeCfg());

    await createDuelHappyPath(creator);
    expect(simulateContract).toHaveBeenCalledTimes(2);

    const retry = creator.fulfillPendingVrf(CREATE_TX_HASH);
    await vi.advanceTimersByTimeAsync(5_000);
    await retry;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(simulateContract).toHaveBeenCalledTimes(3); // retried
  });

  it('D.3 — lost fulfill receipt (timeout) is NOT deduped: retry is safe (empty queue is a no-op)', async () => {
    const { publicClient, simulateContract } = makePublicClient('success', true);
    const creator = new DuelCreator(makeWalletClient(), publicClient, makeNonceQueue(), makeCfg());

    await createDuelHappyPath(creator);
    expect(simulateContract).toHaveBeenCalledTimes(2);

    const retry = creator.fulfillPendingVrf(CREATE_TX_HASH);
    await vi.advanceTimersByTimeAsync(5_000);
    await retry;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(simulateContract).toHaveBeenCalledTimes(3); // retried
  });
});
