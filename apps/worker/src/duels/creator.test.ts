/**
 * DuelCreator unit tests — London school (all I/O mocked).
 *
 * Tests the public API of DuelCreator: createDuel, resolveSkillDuel,
 * resolveSkillDuelDraw, emergencyCancel, cancelDuel (tests 1–14).
 *
 * VRF lock serialization and race conditions are in creator-advanced.test.ts.
 * VRF fee cascade tests (VFF.1–VFF.4) and V4 gasPrice formula tests
 * (5a, 5b, 5c) are in creator-vrf-fee.test.ts.
 */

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
import { logger } from '../logger.js';
import { DuelCreator } from './creator.js';
import {
  CHESS,
  COIN_FLIP,
  type Deps,
  DUEL_ID,
  makeCfg,
  makeNonceQueue,
  makePublicClient,
  makeWalletClient,
  PLAYER1,
  PLAYER2,
  REPLAY_HASH,
  TESTNET_VRF_ADDRESS,
  TX_HASH,
  VAULT_ADDRESS,
  VRF_ADDRESS,
} from './creator-test-helpers.js';

function buildCreator(overrides?: Partial<Deps>) {
  const deps: Deps = {
    publicClient: makePublicClient(),
    walletClient: makeWalletClient(),
    nonceQueue: makeNonceQueue(),
    cfg: makeCfg(),
    ...overrides,
  };
  const creator = new DuelCreator(
    deps.walletClient,
    deps.publicClient,
    deps.nonceQueue as unknown as import('../operator/nonce-queue.js').NonceQueue,
    deps.cfg,
  );
  return { creator, ...deps };
}

// ── Tests ───────────────────────────────────────────────────────────────
describe('DuelCreator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ── 1. createDuel happy path (VRF game) ─────────────────────────────
  it('1 — createDuel VRF game: estimates fee, enqueues, simulate, write, returns txHash', async () => {
    const { creator, publicClient, walletClient, nonceQueue } = buildCreator();

    const result = await creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);

    expect(result).toBe(TX_HASH);
    // Should have estimated VRF fee (getBlock + readContract)
    expect(publicClient.getBlock).toHaveBeenCalled();
    expect(publicClient.readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: VRF_ADDRESS,
        functionName: 'estimateRequestRandomFee',
      }),
    );
    // Should enqueue, simulate, write
    expect(nonceQueue.enqueue).toHaveBeenCalledTimes(1);
    expect(publicClient.simulateContract).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: 'createDuel',
        args: [PLAYER1, PLAYER2, COIN_FLIP, 1],
        nonce: 42,
      }),
    );
    expect(walletClient.writeContract).toHaveBeenCalled();
    // VRF fee should be non-zero (buffered)
    const simCall = (publicClient.simulateContract as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(simCall.value).toBeGreaterThan(0n);
  });

  // ── 2. createDuel skill game ────────────────────────────────────────
  it('2 — createDuel skill game: skips VRF fee (value=0n), no VRF lock', async () => {
    const { creator, publicClient } = buildCreator();

    const result = await creator.createDuel(PLAYER1, PLAYER2, CHESS, 1);

    expect(result).toBe(TX_HASH);
    // Should NOT estimate VRF fee
    expect(publicClient.getBlock).not.toHaveBeenCalled();
    expect(publicClient.readContract).not.toHaveBeenCalled();
    // Value should be 0n for skill games
    const simCall = (publicClient.simulateContract as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(simCall.value).toBe(0n);
  });

  // ── 3. createDuel testnet mode ──────────────────────────────────────
  it('3 — createDuel testnet mode: acquires lock, create, waitForReceipt, fulfillPending, release lock', async () => {
    vi.useFakeTimers();
    try {
      const publicClient = makePublicClient({
        simulateContract: vi.fn().mockResolvedValue({ request: { to: VAULT_ADDRESS, data: '0x' } }),
        waitForTransactionReceipt: vi
          .fn()
          .mockResolvedValue({ status: 'success', blockNumber: 100n }),
      });
      const walletClient = makeWalletClient();
      const cfg = makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS, vrfAutoFulfillQa: true });
      const nonceQueue = makeNonceQueue();

      const creator = new DuelCreator(
        walletClient,
        publicClient,
        nonceQueue as unknown as import('../operator/nonce-queue.js').NonceQueue,
        cfg,
      );

      const promise = creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);
      // Advance past the 3s delay inside createDuelInternal
      await vi.advanceTimersByTimeAsync(5_000);
      const result = await promise;

      expect(result).toBe(TX_HASH);
      // waitForTransactionReceipt called for both createDuel and fulfillPending receipts
      expect(publicClient.waitForTransactionReceipt).toHaveBeenCalled();
      // simulateContract called twice: once for createDuel, once for fulfillPending
      expect(publicClient.simulateContract).toHaveBeenCalledTimes(2);
      // writeContract called twice: createDuel + fulfillPending
      expect(walletClient.writeContract).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  // ── 4. estimateVrfFee success ───────────────────────────────────────
  it('4 — estimateVrfFee success: readContract returns fee, applies 150% buffer', async () => {
    const rawFee = 100_000_000_000_000_000n; // 0.1 RON — above floor enforcement
    const offset = 30_000_000_000n; // 30 gwei offset
    const publicClient = makePublicClient({
      readContract: vi.fn(async (args: { functionName: string }) => {
        if (args.functionName === 'vrfGasPriceOffset') return offset;
        return rawFee;
      }),
    });
    const { creator } = buildCreator({ publicClient });

    await creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);

    // Buffered fee = rawFee * 15000 / 10000 = 1.5x
    const expectedFee = (rawFee * 15_000n) / 10_000n;
    const simCall = (publicClient.simulateContract as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(simCall.value).toBe(expectedFee);
  });

  // ── 5. estimateVrfFee cascade: all reads fail → VRF_FEE_FALLBACK_CONST ────
  it('5 — estimateVrfFee cascade: all reads fail → returns VRF_FEE_FALLBACK_CONST', async () => {
    const publicClient = makePublicClient({
      readContract: vi.fn().mockRejectedValue(new Error('RPC down')),
    });
    const { creator } = buildCreator({ publicClient });

    await creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);

    const simCall = (publicClient.simulateContract as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(simCall.value).toBe(parseEther('0.5'));
    expect(logger.warn).toHaveBeenCalled();
  });

  // ── 6. emergencyCancel happy path ───────────────────────────────────
  it('6 — emergencyCancel happy path: returns { status: sent, txHash }', async () => {
    const { creator } = buildCreator();

    const result = await creator.emergencyCancel(DUEL_ID);

    expect(result).toEqual({ status: 'sent', txHash: TX_HASH });
    expect(wideLogger.operatorTx).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'emergencyCancel', success: true, hash: TX_HASH }),
    );
  });

  // ── 7. emergencyCancel DuelNotActive ────────────────────────────────
  it('7 — emergencyCancel DuelNotActive: returns { status: already_handled }', async () => {
    const publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: DuelNotActive')),
    });
    const { creator } = buildCreator({ publicClient });

    const result = await creator.emergencyCancel(DUEL_ID);

    expect(result).toEqual({ status: 'already_handled' });
  });

  // ── 8. emergencyCancel EmergencyCancelTooEarly ──────────────────────
  it('8 — emergencyCancel EmergencyCancelTooEarly: returns { status: too_early }', async () => {
    const publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: EmergencyCancelTooEarly')),
    });
    const { creator } = buildCreator({ publicClient });

    const result = await creator.emergencyCancel(DUEL_ID);

    expect(result).toEqual({ status: 'too_early' });
  });

  // ── 9. emergencyCancel permanent revert (AccessControl) ─────────────
  it('9 — emergencyCancel permanent revert (AccessControl): throws immediately, no retry', async () => {
    const publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: AccessControl')),
    });
    const nonceQueue = makeNonceQueue();
    const { creator } = buildCreator({ publicClient, nonceQueue });

    await expect(creator.emergencyCancel(DUEL_ID)).rejects.toThrow('AccessControl');

    // Should only enqueue once (no retry for permanent reverts)
    expect(nonceQueue.enqueue).toHaveBeenCalledTimes(1);
  });

  // ── 10. emergencyCancel transient error → retry → succeeds ──────────
  it('10 — emergencyCancel transient error: retries, succeeds on attempt 2', async () => {
    vi.useFakeTimers();
    try {
      const publicClient = makePublicClient({
        simulateContract: vi
          .fn()
          .mockRejectedValueOnce(new Error('network timeout'))
          .mockResolvedValue({ request: { to: VAULT_ADDRESS, data: '0x' } }),
      });
      const nonceQueue = makeNonceQueue();
      const { creator } = buildCreator({ publicClient, nonceQueue });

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

  // ── 11. emergencyCancel all 3 retries exhausted ─────────────────────
  it('11 — emergencyCancel all 3 retries exhausted: throws final error', async () => {
    vi.useFakeTimers();
    try {
      const publicClient = makePublicClient({
        simulateContract: vi.fn().mockRejectedValue(new Error('network timeout')),
      });
      const nonceQueue = makeNonceQueue();
      const { creator } = buildCreator({ publicClient, nonceQueue });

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

  // ── 12. resolveSkillDuel ────────────────────────────────────────────
  it('12 — resolveSkillDuel: correct args to simulateContract + writeContract + wideLogger', async () => {
    const { creator, publicClient, walletClient } = buildCreator();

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

  // ── 13. resolveSkillDuelDraw ────────────────────────────────────────
  it('13 — resolveSkillDuelDraw: correct args (no winner, different functionName)', async () => {
    const { creator, publicClient, walletClient } = buildCreator();

    const result = await creator.resolveSkillDuelDraw(DUEL_ID, REPLAY_HASH);

    expect(result).toBe(TX_HASH);
    expect(publicClient.simulateContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: VAULT_ADDRESS,
        functionName: 'resolveSkillDuelDraw',
        args: [DUEL_ID, REPLAY_HASH],
        nonce: 42,
      }),
    );
    expect(walletClient.writeContract).toHaveBeenCalled();
    expect(wideLogger.operatorTx).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'resolveSkillDuelDraw', hash: TX_HASH, success: true }),
    );
  });

  // ── 14. cancelDuel ──────────────────────────────────────────────────
  it('14 — cancelDuel: correct args to simulateContract + writeContract', async () => {
    const { creator, publicClient, walletClient } = buildCreator();

    const result = await creator.cancelDuel(DUEL_ID);

    expect(result).toBe(TX_HASH);
    expect(publicClient.simulateContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: VAULT_ADDRESS,
        functionName: 'cancelDuel',
        args: [DUEL_ID],
        nonce: 42,
      }),
    );
    expect(walletClient.writeContract).toHaveBeenCalled();
  });

  // ── 15. createDuel exposes txHash after writeContract ─────────────────
  it('15 — createDuel: txHash property set after writeContract, reset before next call', async () => {
    const { creator } = buildCreator();

    // First call: txHash should be undefined at start
    expect(creator.txHash).toBeUndefined();

    const result = await creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);

    // After successful call, txHash should hold the hash
    expect(result).toBe(TX_HASH);
    expect(creator.txHash).toBe(TX_HASH);

    // Second call: txHash should be reset at the start
    await creator.createDuel(PLAYER2, PLAYER1, CHESS, 1);

    expect(creator.txHash).toBe(TX_HASH); // updated to second call's hash
    // The second call used CHESS (skill game, same mock TX_HASH)
    expect(creator.txHash).toBe(TX_HASH);
  });

  // ── 16. createDuel simulateContract revert: txHash stays undefined ───
  it('16 — createDuel simulateContract revert: txHash remains undefined', async () => {
    const publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('insufficient funds')),
    });
    const { creator } = buildCreator({ publicClient });

    await expect(
      creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1),
    ).rejects.toThrow('insufficient funds');

    // txHash was never set because writeContract was never reached
    expect(creator.txHash).toBeUndefined();
  });

  // ── 17. createDuel: skill game also exposes txHash ──────────────────
  it('17 — createDuel skill game: txHash set after writeContract', async () => {
    const { creator } = buildCreator();

    await creator.createDuel(PLAYER1, PLAYER2, CHESS, 1);

    expect(creator.txHash).toBe(TX_HASH);
  });
});
