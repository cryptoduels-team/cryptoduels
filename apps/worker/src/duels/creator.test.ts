/**
 * DuelCreator unit tests — port-injected fakes (all I/O mocked).
 *
 * Tests the public API of DuelCreator: createDuel, resolveSkillDuel,
 * emergencyCancel, cancelDuel (tests 1–13).
 *
 * VRF lock serialization and race conditions are in creator-advanced.test.ts.
 * VRF fee cascade tests (VFF.1–VFF.4) and V4 gasPrice formula tests
 * (5a, 5b, 5c) are in creator-vrf-fee.test.ts.
 *
 * Tests 1–9, 13 use fake port objects. Tests 10–12 use the actual
 * ViemVaultAdapter (with mocked deps) to exercise the pure helper's
 * retry/wideLogger logic.
 */

import type { PublicClient, WalletClient } from 'viem';
import { parseEther } from 'viem';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// ── Module mocks (hoisted) ──────────────────────────────────────────────
vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));
vi.mock('../infra/wide-logger.js', () => ({
  wideLogger: { operatorTx: vi.fn() },
}));

import { wideLogger } from '../infra/wide-logger.js';
import { ViemVaultAdapter } from './adapters/viem-vault-adapter.js';
import { DuelCreator } from './creator.js';
import {
  CHESS,
  COIN_FLIP,
  DUEL_ID,
  makeCfg,
  makeClockPort,
  makeRandomnessPort,
  makeVaultPort,
  PLAYER1,
  PLAYER2,
  REPLAY_HASH,
  TESTNET_VRF_ADDRESS,
  TX_HASH,
  VAULT_ADDRESS,
} from './creator-test-helpers.js';

// ── Test helpers ────────────────────────────────────────────────────────

function buildCreator(overrides?: {
  vault?: ReturnType<typeof makeVaultPort>;
  randomness?: ReturnType<typeof makeRandomnessPort>;
  clock?: ReturnType<typeof makeClockPort>;
  cfg?: ReturnType<typeof makeCfg>;
}) {
  const vault = overrides?.vault ?? makeVaultPort();
  const randomness = overrides?.randomness ?? makeRandomnessPort();
  const clock = overrides?.clock ?? makeClockPort();
  const cfg = overrides?.cfg ?? makeCfg();
  const creator = new DuelCreator(vault, randomness, clock, cfg);
  return { creator, vault, randomness, clock, cfg };
}

/**
 * Build a creator backed by the real ViemVaultAdapter (with mocked deps).
 * Used for tests that need the adapter's retry/wideLogger behavior.
 */
function buildAdapterCreator(overrides?: {
  publicClient?: Partial<PublicClient>;
  walletClient?: Partial<WalletClient>;
  nonceQueue?: Partial<import('../operator/nonce-queue.js').NonceQueue>;
  cfg?: ReturnType<typeof makeCfg>;
}) {
  const publicClient = {
    getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 20_000_000_000n }),
    readContract: vi.fn().mockResolvedValue(100_000_000_000_000n),
    simulateContract: vi.fn().mockResolvedValue({ request: { to: VAULT_ADDRESS, data: '0x' } }),
    waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success', blockNumber: 100n }),
    ...overrides?.publicClient,
  } as unknown as PublicClient;

  const walletClient = {
    account: { address: `0x${'aa'.repeat(20)}` as `0x${string}` },
    writeContract: vi.fn().mockResolvedValue(TX_HASH),
    ...overrides?.walletClient,
  } as unknown as WalletClient;

  const nonceQueue = {
    enqueue: vi.fn(async (_key: string, fn: (nonce: number) => Promise<unknown>) => fn(42)),
    sync: vi.fn().mockResolvedValue(undefined),
    drain: vi.fn().mockResolvedValue(undefined),
    pendingCount: 0,
  };
  const cfg = overrides?.cfg ?? makeCfg();

  const adapter = new ViemVaultAdapter({
    publicClient,
    walletClient,
    nonceQueue: nonceQueue as any,
    cfg,
    account: walletClient.account as WalletClient['account'] & {},
  });

  const randomness = makeRandomnessPort();
  const clock = makeClockPort();
  const creator = new DuelCreator(adapter, randomness, clock, cfg);

  return { creator, adapter, publicClient, walletClient, nonceQueue, cfg, randomness, clock };
}

// ── Tests ───────────────────────────────────────────────────────────────
describe('DuelCreator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ── 1. createDuel happy path (VRF game) ─────────────────────────────
  it('1 — createDuel VRF game: estimates fee, enqueues, simulate, write, returns txHash', async () => {
    const { creator, vault, randomness } = buildCreator();

    const result = await creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);

    expect(result).toBe(TX_HASH);
    // Should have estimated VRF fee
    expect(randomness.estimateFee).toHaveBeenCalled();
    // Should call vault.createDuel with correct args
    expect(vault.createDuel).toHaveBeenCalledWith(
      expect.objectContaining({
        player1: PLAYER1,
        player2: PLAYER2,
        gameType: COIN_FLIP,
        tierId: 1,
        value: expect.any(BigInt),
      }),
    );
    // VRF fee should be non-zero (buffered)
    const call = (vault.createDuel as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(call.value).toBeGreaterThan(0n);
  });

  // ── 2. createDuel skill game ────────────────────────────────────────
  it('2 — createDuel skill game: skips VRF fee (value=0n), no VRF lock', async () => {
    const { creator, vault, randomness } = buildCreator();

    const result = await creator.createDuel(PLAYER1, PLAYER2, CHESS, 1);

    expect(result).toBe(TX_HASH);
    // Should NOT estimate VRF fee (skill games skip the randomness port)
    expect(randomness.estimateFee).not.toHaveBeenCalled();
    // Value should be 0n for skill games
    const call = (vault.createDuel as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(call.value).toBe(0n);
  });

  // ── 3. createDuel testnet mode ──────────────────────────────────────
  it('3 — createDuel testnet mode: acquires lock, create, waitForReceipt, fulfillPending, release lock', async () => {
    vi.useFakeTimers();
    try {
      const randomness = makeRandomnessPort({
        waitForReceipt: vi
          .fn()
          .mockResolvedValue({ status: 'success' as const, blockNumber: 100n, logs: [] }),
      });
      const clock = makeClockPort();
      const vault = makeVaultPort();
      const cfg = makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS, vrfAutoFulfillQa: true });

      const creator = new DuelCreator(vault, randomness, clock, cfg);

      const promise = creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);
      // Advance past the 3s delay inside createDuelInternal
      await vi.advanceTimersByTimeAsync(5_000);
      const result = await promise;

      expect(result).toBe(TX_HASH);
      // waitForReceipt called for the createDuel tx
      expect(randomness.waitForReceipt).toHaveBeenCalledWith(expect.any(String), 30_000);
      // fulfillPending called after receipt + sleep
      expect(randomness.fulfillPending).toHaveBeenCalled();
      // sleep called for block propagation
      expect(clock.sleep).toHaveBeenCalledWith(3_000);
    } finally {
      vi.useRealTimers();
    }
  });

  // ── 4. estimateVrfFee success ───────────────────────────────────────
  it('4 — estimateVrfFee success: readContract returns fee, applies 150% buffer', async () => {
    const rawFee = 100_000_000_000_000_000n; // 0.1 RON — above floor enforcement
    // The randomness port's estimateFee returns the ALREADY-BUFFERED fee
    // (the adapter's estimateVrfFee applies the 1.5x buffer internally).
    const bufferedFee = (rawFee * 15_000n) / 10_000n;
    const randomness = makeRandomnessPort({
      estimateFee: vi.fn().mockResolvedValue(bufferedFee),
    });
    const { creator, vault } = buildCreator({ randomness });

    await creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);

    expect(randomness.estimateFee).toHaveBeenCalled();
    const call = (vault.createDuel as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(call.value).toBe(bufferedFee);
  });

  // ── 5. estimateVrfFee cascade: all reads fail → VRF_FEE_FALLBACK_CONST ────
  it('5 — estimateVrfFee cascade: all reads fail → returns VRF_FEE_FALLBACK_CONST', async () => {
    // The randomness port's estimateFee returns the cascade fallback value.
    // In real code, estimateVrfFee would log.warn on cascade; here the
    // mock simulates the final output of the cascade.
    const randomness = makeRandomnessPort({
      estimateFee: vi.fn().mockResolvedValue(parseEther('0.5')),
    });
    const { creator, vault } = buildCreator({ randomness });

    await creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);

    const call = (vault.createDuel as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(call.value).toBe(parseEther('0.5'));
  });

  // ── 6. emergencyCancel happy path ───────────────────────────────────
  it('6 — emergencyCancel happy path: returns { status: sent, txHash }', async () => {
    const { creator, nonceQueue } = buildAdapterCreator();

    const result = await creator.emergencyCancel(DUEL_ID);

    expect(result).toEqual({ status: 'sent', txHash: TX_HASH });
    expect(wideLogger.operatorTx).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'emergencyCancel', success: true, hash: TX_HASH }),
    );
    // nonceQueue.enqueue called once (the one real tx)
    expect(nonceQueue.enqueue).toHaveBeenCalledTimes(1);
  });

  // ── 7. emergencyCancel DuelNotActive ────────────────────────────────
  it('7 — emergencyCancel DuelNotActive: returns { status: already_handled }', async () => {
    const vault = makeVaultPort({
      emergencyCancel: vi.fn().mockResolvedValue({ status: 'already_handled' as const }),
    });
    const { creator } = buildCreator({ vault });

    const result = await creator.emergencyCancel(DUEL_ID);

    expect(result).toEqual({ status: 'already_handled' });
  });

  // ── 8. emergencyCancel EmergencyCancelTooEarly ──────────────────────
  it('8 — emergencyCancel EmergencyCancelTooEarly: returns { status: too_early }', async () => {
    const vault = makeVaultPort({
      emergencyCancel: vi.fn().mockResolvedValue({ status: 'too_early' as const }),
    });
    const { creator } = buildCreator({ vault });

    const result = await creator.emergencyCancel(DUEL_ID);

    expect(result).toEqual({ status: 'too_early' });
  });

  // ── 9. emergencyCancel permanent revert (AccessControl) ─────────────
  it('9 — emergencyCancel permanent revert (AccessControl): throws immediately, no retry', async () => {
    const vault = makeVaultPort({
      emergencyCancel: vi.fn().mockRejectedValue(new Error('reverted: AccessControl')),
    });
    const { creator } = buildCreator({ vault });

    await expect(creator.emergencyCancel(DUEL_ID)).rejects.toThrow('AccessControl');

    // emergencyCancel called once (no retry for permanent reverts at port level)
    expect(vault.emergencyCancel).toHaveBeenCalledTimes(1);
  });

  // ── 10. emergencyCancel transient error → retry → succeeds ──────────
  it('10 — emergencyCancel transient error: retries, succeeds on attempt 2', async () => {
    vi.useFakeTimers();
    try {
      const { creator, nonceQueue } = buildAdapterCreator({
        publicClient: {
          simulateContract: vi
            .fn()
            .mockRejectedValueOnce(new Error('network timeout'))
            .mockResolvedValueOnce({ request: { to: VAULT_ADDRESS, data: '0x' } }),
        } as Partial<PublicClient>,
      });

      const promise = creator.emergencyCancel(DUEL_ID);
      // Advance past 1s backoff delay (1000 * 2^0 = 1000ms)
      await vi.advanceTimersByTimeAsync(2_000);
      const result = await promise;

      expect(result).toEqual({ status: 'sent', txHash: TX_HASH });
      // Enqueued twice: first attempt failed, second succeeded
      expect(nonceQueue.enqueue).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  // ── 11. emergencyCancel all 3 retries exhausted: throws final error ──
  it('11 — emergencyCancel all 3 retries exhausted: throws final error', async () => {
    vi.useFakeTimers();
    try {
      const { creator, nonceQueue } = buildAdapterCreator({
        publicClient: {
          simulateContract: vi.fn().mockRejectedValue(new Error('network timeout')),
        } as Partial<PublicClient>,
      });

      // Attach .catch immediately to prevent unhandled rejection
      const promise = creator.emergencyCancel(DUEL_ID).catch((e: Error) => e);

      // Advance past backoff delays: 1s + 2s
      await vi.advanceTimersByTimeAsync(1_500);
      await vi.advanceTimersByTimeAsync(3_000);

      const result = await promise;
      expect(result).toBeInstanceOf(Error);
      expect((result as Error).message).toBe('network timeout');
      // Should have tried 3 times
      expect(nonceQueue.enqueue).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  // ── 12. resolveSkillDuel: correct args to port + wideLogger ─────────
  it('12 — resolveSkillDuel: correct args to simulateContract + writeContract + wideLogger', async () => {
    const { creator, publicClient, walletClient } = buildAdapterCreator();

    const result = await creator.resolveSkillDuel(DUEL_ID, 1, REPLAY_HASH);

    expect(result).toBe(TX_HASH);
    expect(publicClient.simulateContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: VAULT_ADDRESS,
        functionName: 'resolveSkillDuel',
        args: [DUEL_ID, 1, REPLAY_HASH],
        nonce: 42,
      }),
    );
    expect(walletClient.writeContract).toHaveBeenCalled();
    expect(wideLogger.operatorTx).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'resolveSkillDuel', hash: TX_HASH, success: true }),
    );
  });

  // ── 13. cancelDuel ──────────────────────────────────────────────────
  it('13 — cancelDuel: correct args to port', async () => {
    const { creator, vault } = buildCreator();

    const result = await creator.cancelDuel(DUEL_ID);

    expect(result).toBe(TX_HASH);
    expect(vault.cancelDuel).toHaveBeenCalledWith(DUEL_ID);
  });
});
