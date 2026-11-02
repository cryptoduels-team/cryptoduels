/**
 * Punto 1 - receipt success must fire fulfillPendingVrf on testnet.
 *
 * Bug: when createDuel receipt-wait times out but the tx confirmed,
 * checkReceiptBeforeCompensate verifies receipt and calls onReceiptSuccess,
 * which materializes the duel. BUT on testnet, fulfillPendingVrf is never
 * called. Duel stays ACTIVE on-chain with a pending VRF request.
 *
 * The fix requires wiring a VRF fulfillment callback into the receipt-success
 * path. These tests exercise that contract.
 *
 * T1: receipt success + VRF testnet deps -> fulfillPendingVrf called with txHash.
 * T2: receipt success but testnet VRF NOT configured -> fulfill NOT invoked.
 * T3: fulfill rejects -> checkReceiptBeforeCompensate still returns true.
 * T4: receipt reverted/missing -> fulfill NOT invoked (regression guard).
 *
 * Wiring seam (the real gap): buildOnReceiptSuccess composes materialization
 * with the optional VRF fulfill so the saga recovery path fulfills the pending
 * request on testnet. Verified against Railway duel 209 (obs #5277).
 *
 * W1: builder + fulfill dep + receipt success -> fulfill called once with txHash.
 * W2: builder without fulfill dep (production) -> materialize works, no fulfill.
 * W3: fulfill rejects -> callback rejects AFTER materialization completed.
 * W4: DuelCreator public fulfillPendingVrf — config guard + VRF lock + propagation wait.
 */

import { encodeAbiParameters, encodeEventTopics } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../../__tests__/factories/constants.js';
import { SystemClock } from '../../duels/adapters/system-clock.js';
import {
  type RandomnessAdapterDeps,
  ViemRandomnessAdapter,
} from '../../duels/adapters/viem-randomness-adapter.js';
import {
  type VaultAdapterDeps,
  ViemVaultAdapter,
} from '../../duels/adapters/viem-vault-adapter.js';
import { DuelCreator } from '../../duels/creator.js';
import {
  TX_HASH as CREATOR_TX_HASH,
  makeCfg,
  makeNonceQueue,
  makePublicClient,
  makeWalletClient,
  TESTNET_VRF_ADDRESS,
  VAULT_ADDRESS,
} from '../../duels/creator-test-helpers.js';
import { vaultAbi } from '../../operator/abi.js';
import { checkReceiptBeforeCompensate } from './create-duel-compensate.js';
import { buildOnReceiptSuccess, type OnReceiptSource } from './materialize-duel-from-receipt.js';

vi.mock('../../events/commands/created.js', () => ({
  handleDuelCreated: vi.fn(),
}));

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const { handleDuelCreated } = await import('../../events/commands/created.js');

const TX_HASH = '0xaaaa' as `0x${string}`;
const WIRE_TX_HASH = `0x6666${'00'.repeat(30)}` as `0x${string}`;

/** Build a decodable DuelCreated receipt (same layout as production logs). */
function buildDecodableReceipt(txHash: string) {
  const player1 = '0x1111111111111111111111111111111111111111' as `0x${string}`;
  const player2 = '0x2222222222222222222222222222222222222222' as `0x${string}`;
  const topicsArr = encodeEventTopics({
    abi: vaultAbi,
    eventName: 'DuelCreated',
    args: { duelId: 1n, player1, player2, gameType: 0, tierId: 1, entryAmount: 1000000n },
  } as never);
  const data = encodeAbiParameters(
    [{ type: 'uint8' }, { type: 'uint8' }, { type: 'uint256' }],
    [0, 1, 1000000n],
  );
  return {
    blockHash: `0x${'ab'.repeat(32)}`,
    blockNumber: 123n,
    contractAddress: null,
    cumulativeGasUsed: 500_000n,
    from: player1,
    gasUsed: 200_000n,
    logs: [
      {
        address: VAULT_ADDRESS,
        blockHash: `0x${'ab'.repeat(32)}`,
        blockNumber: 123n,
        data,
        logIndex: 0,
        removed: false,
        topics: topicsArr,
        transactionHash: txHash as `0x${string}`,
        transactionIndex: 0,
      },
    ],
    logsBloom: `0x${'00'.repeat(256)}`,
    status: 'success' as const,
    to: VAULT_ADDRESS,
    transactionHash: txHash as `0x${string}`,
    type: '0x2' as const,
  } as never;
}

function makeBuilderDeps(
  overrides: {
    getTransactionReceipt?: ReturnType<typeof vi.fn>;
    fulfillPendingVrf?: ReturnType<typeof vi.fn>;
  } = {},
): OnReceiptSource {
  const receipt =
    overrides.getTransactionReceipt ??
    vi.fn().mockResolvedValue(buildDecodableReceipt(WIRE_TX_HASH));
  return {
    publicClient: { getTransactionReceipt: receipt } as unknown as OnReceiptSource['publicClient'],
    duelState: {
      hasDuel: vi.fn().mockReturnValue(false),
      addDuel: vi.fn(),
      trackVrfRequest: vi.fn(),
    } as never,
    vaultAddress: VAULT_ADDRESS,
    sessions: { notifyPlayer: vi.fn() },
    fulfillPendingVrf: overrides.fulfillPendingVrf,
  } as unknown as OnReceiptSource;
}

function makeDeps(overrides: Record<string, unknown> = {}) {
  return {
    duelCreator: {
      createDuel: vi.fn(),
    },
    matchmaking: {
      clearDuel: vi.fn(),
      addPlayer: vi.fn().mockResolvedValue({ success: true }),
    },
    sessions: {
      notifyPlayers: vi.fn(),
    },
    receiptCheck: vi.fn().mockResolvedValue({ status: 'success' }),
    onReceiptSuccess: vi.fn().mockResolvedValue(undefined),
    bus: { emit: vi.fn() },
    ...overrides,
  };
}

// ── T1 - receipt success + testnet VRF -> fulfillPendingVrf called ─────

describe('T1 - receipt success fires VRF fulfill callback', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it('T1 - receipt success + onReceiptSuccess provided -> called with txHash', async () => {
    const onReceiptSuccess = vi.fn().mockResolvedValue(undefined);
    const deps = makeDeps({ onReceiptSuccess });

    const result = await checkReceiptBeforeCompensate(TX_HASH, PLAYER_A, PLAYER_B, deps as never);

    expect(result).toBe(true);
    expect(onReceiptSuccess).toHaveBeenCalledOnce();
    expect(onReceiptSuccess).toHaveBeenCalledWith(TX_HASH);
  });
});

// ── T2 - no onReceiptSuccess -> VRF not invoked ──────────────────────

describe('T2 - testnet VRF not configured -> fulfill NOT invoked', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it('T2 - onReceiptSuccess absent -> no throw, returns true', async () => {
    const deps = makeDeps({ onReceiptSuccess: undefined });

    const result = await checkReceiptBeforeCompensate(TX_HASH, PLAYER_A, PLAYER_B, deps as never);

    // Must not throw and must still skip compensation (trust-chain).
    expect(result).toBe(true);
  });
});

// ── T3 - onReceiptSuccess rejects -> logged not thrown ────────────────

describe('T3 - fulfill rejects -> logged not thrown', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it('T3 - callback rejects -> returns true, error not thrown', async () => {
    const onReceiptSuccess = vi.fn().mockRejectedValue(new Error('VRF fulfill RPC timeout'));
    const deps = makeDeps({ onReceiptSuccess });

    const result = await checkReceiptBeforeCompensate(TX_HASH, PLAYER_A, PLAYER_B, deps as never);

    // Must return true (skip compensation) even when the callback fails.
    // The error is logged, not thrown.
    expect(result).toBe(true);
    expect(onReceiptSuccess).toHaveBeenCalledOnce();
  });
});

// ── T4 - receipt reverted/missing -> fulfill NOT invoked ──────────────

describe('T4 - receipt reverted/missing -> fulfill NOT invoked (regression)', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it('T4a - receipt failure -> onReceiptSuccess not called, returns false', async () => {
    const onReceiptSuccess = vi.fn().mockResolvedValue(undefined);
    const receiptCheck = vi.fn().mockResolvedValue({ status: 'failure' });
    const deps = makeDeps({ receiptCheck, onReceiptSuccess });

    const result = await checkReceiptBeforeCompensate(TX_HASH, PLAYER_A, PLAYER_B, deps as never);

    expect(result).toBe(false);
    expect(onReceiptSuccess).not.toHaveBeenCalled();
  });

  it('T4b - receipt null (missing) -> onReceiptSuccess not called, returns false', async () => {
    const onReceiptSuccess = vi.fn().mockResolvedValue(undefined);
    const receiptCheck = vi.fn().mockResolvedValue(null);
    const deps = makeDeps({ receiptCheck, onReceiptSuccess });

    const result = await checkReceiptBeforeCompensate(TX_HASH, PLAYER_A, PLAYER_B, deps as never);

    expect(result).toBe(false);
    expect(onReceiptSuccess).not.toHaveBeenCalled();
  });
});

// ── W1-W3 — builder composes materialization with the VRF fulfill ─────

describe('buildOnReceiptSuccess — VRF fulfill wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('W1 — testnet fulfill dep + receipt success -> fulfill called once with txHash', async () => {
    const fulfillPendingVrf = vi.fn().mockResolvedValue(undefined);
    const callback = buildOnReceiptSuccess(makeBuilderDeps({ fulfillPendingVrf }));

    expect(callback).toBeDefined();
    if (!callback) throw new Error('builder returned undefined');
    await callback(WIRE_TX_HASH);

    expect(handleDuelCreated).toHaveBeenCalledTimes(1);
    expect(fulfillPendingVrf).toHaveBeenCalledOnce();
    expect(fulfillPendingVrf).toHaveBeenCalledWith(WIRE_TX_HASH);
  });

  it('W2 — no fulfill dep (production) -> materialize works, no fulfill possible', async () => {
    const callback = buildOnReceiptSuccess(makeBuilderDeps());

    expect(callback).toBeDefined();
    if (!callback) throw new Error('builder returned undefined');
    await callback(WIRE_TX_HASH);

    expect(handleDuelCreated).toHaveBeenCalledTimes(1);
  });

  it('W3 — fulfill rejects -> callback rejects AFTER materialization completed', async () => {
    const fulfillPendingVrf = vi.fn().mockRejectedValue(new Error('VRF fulfill RPC timeout'));
    const callback = buildOnReceiptSuccess(makeBuilderDeps({ fulfillPendingVrf }));

    if (!callback) throw new Error('builder returned undefined');
    await expect(callback(WIRE_TX_HASH)).rejects.toThrow('VRF fulfill RPC timeout');
    expect(handleDuelCreated).toHaveBeenCalledTimes(1);
  });
});

// ── W4 — DuelCreator public fulfillPendingVrf (recovery path) ─────────

describe('DuelCreator.fulfillPendingVrf — public recovery method', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function makeCreator(cfgOverrides: Parameters<typeof makeCfg>[0]) {
    const nonceQueue = makeNonceQueue();
    const publicClient = makePublicClient();
    const walletClient = makeWalletClient();
    const cfg = makeCfg(cfgOverrides);
    const deps = {
      publicClient,
      walletClient,
      nonceQueue,
      cfg,
      account: walletClient.account,
    };
    const creator = new DuelCreator(
      new ViemVaultAdapter(deps as unknown as VaultAdapterDeps),
      new ViemRandomnessAdapter(deps as unknown as RandomnessAdapterDeps),
      new SystemClock(),
      cfg,
    );
    return { creator, nonceQueue };
  }

  it('W4a — production config (no testnet VRF) -> no-op, enqueue never called', async () => {
    const { creator, nonceQueue } = makeCreator({});

    const publicFulfill = (
      creator as unknown as {
        fulfillPendingVrf: (h: `0x${string}`) => Promise<void>;
      }
    ).fulfillPendingVrf;
    await publicFulfill.call(creator, CREATOR_TX_HASH);

    expect(nonceQueue.enqueue).not.toHaveBeenCalled();
  });

  it('W4b — testnet config -> propagation wait BEFORE enqueue, then fulfillPending tx', async () => {
    const { creator, nonceQueue } = makeCreator({
      testnetVrfAddress: TESTNET_VRF_ADDRESS,
      vrfAutoFulfillQa: true,
    });

    const publicFulfill = (
      creator as unknown as {
        fulfillPendingVrf: (h: `0x${string}`) => Promise<void>;
      }
    ).fulfillPendingVrf;
    const promise = publicFulfill.call(creator, CREATOR_TX_HASH);

    // Propagation wait must happen BEFORE the fulfill tx is enqueued.
    expect(nonceQueue.enqueue).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(35_000);
    await promise;

    expect(nonceQueue.enqueue).toHaveBeenCalledOnce();
    expect(nonceQueue.enqueue.mock.calls[0]?.[0]).toBe(`fulfillVrf:${CREATOR_TX_HASH}`);
  });

  it('W5 — same txHash fulfilled twice -> enqueue called exactly once', async () => {
    const { creator, nonceQueue } = makeCreator({
      testnetVrfAddress: TESTNET_VRF_ADDRESS,
      vrfAutoFulfillQa: true,
    });

    const publicFulfill = (
      creator as unknown as {
        fulfillPendingVrf: (h: `0x${string}`) => Promise<void>;
      }
    ).fulfillPendingVrf;

    // First invocation: the happy path (or recovery) fulfills.
    const first = publicFulfill.call(creator, CREATOR_TX_HASH);
    await vi.advanceTimersByTimeAsync(35_000);
    await first;
    expect(nonceQueue.enqueue).toHaveBeenCalledOnce();

    // Second invocation for the SAME txHash (e.g. the saga recovery path
    // after the happy path already fulfilled) must be a no-op.
    const second = publicFulfill.call(creator, CREATOR_TX_HASH);
    await vi.advanceTimersByTimeAsync(35_000);
    await second;
    expect(nonceQueue.enqueue).toHaveBeenCalledOnce();
  });
});
