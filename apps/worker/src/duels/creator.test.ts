/**
 * DuelCreator unit tests — London school (all I/O mocked).
 *
 * Tests the public API of DuelCreator: createDuel, resolveSkillDuel,
 * resolveSkillDuelDraw, emergencyCancel, cancelDuel, plus the private
 * estimateVrfFee fallback path.
 */

import type { PublicClient, WalletClient } from 'viem';
import { parseEther } from 'viem';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';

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

// ── Constants ───────────────────────────────────────────────────────────
const PLAYER1 = '0x1111111111111111111111111111111111111111' as const;
const PLAYER2 = '0x2222222222222222222222222222222222222222' as const;
const TX_HASH = '0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890' as const;
const VAULT_ADDRESS = '0x3333333333333333333333333333333333333333' as const;
const VRF_ADDRESS = '0x4444444444444444444444444444444444444444' as const;
const TESTNET_VRF_ADDRESS = '0x5555555555555555555555555555555555555555' as const;

const COIN_FLIP = 0 as const; // VRF game
const CHESS = 3 as const; // Skill game
const VRF_CALLBACK_GAS_LIMIT = 500_000n; // mirrors creator.ts; used in V4 formula assertions

const DUEL_ID = 42n;
const REPLAY_HASH = `0x${'cc'.repeat(32)}` as `0x${string}`;
const OPERATOR_ACCOUNT = { address: `0x${'aa'.repeat(20)}` } as const;

// ── Mock factories ──────────────────────────────────────────────────────
function makeCfg(overrides?: Partial<Config>): Config {
  return {
    vaultAddress: VAULT_ADDRESS,
    vrfAddress: VRF_ADDRESS,
    testnetVrfAddress: '',
    chainId: 2020,
    roninRpcUrl: 'https://rpc.example.com',
    ...overrides,
  } as Config;
}

function makePublicClient(overrides?: Record<string, unknown>): PublicClient {
  return {
    getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 20_000_000_000n }),
    readContract: vi.fn().mockResolvedValue(100_000_000_000_000n),
    simulateContract: vi.fn().mockResolvedValue({ request: { to: VAULT_ADDRESS, data: '0x' } }),
    waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success', blockNumber: 100n }),
    ...overrides,
  } as unknown as PublicClient;
}

function makeWalletClient(): WalletClient {
  return {
    account: OPERATOR_ACCOUNT,
    writeContract: vi.fn().mockResolvedValue(TX_HASH),
  } as unknown as WalletClient;
}

function makeNonceQueue() {
  return {
    enqueue: vi.fn(async (_key: string, fn: (nonce: number) => Promise<unknown>) => fn(42)),
  };
}

type MockNonceQueue = ReturnType<typeof makeNonceQueue>;

interface Deps {
  publicClient: PublicClient;
  walletClient: WalletClient;
  nonceQueue: MockNonceQueue;
  cfg: Config;
}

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
      const cfg = makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS });
      const nonceQueue = makeNonceQueue();

      const creator = new DuelCreator(walletClient, publicClient, nonceQueue as unknown as import('../operator/nonce-queue.js').NonceQueue, cfg);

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
    const rawFee = 100_000_000_000_000n; // 0.0001 ETH
    const publicClient = makePublicClient({
      readContract: vi.fn().mockResolvedValue(rawFee),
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

  // ── 5a. gasPrice formula matches contract V4: baseFee + vrfGasPriceOffset ──
  it('5a — estimateVrfFee reads vrfGasPriceOffset from vault and computes gasPrice = baseFee + offset', async () => {
    const baseFee = 1_000_000_000n; // 1 gwei (L2 post-hardfork)
    const offset = 30_000_000_000n; // 30 gwei (V4 default)
    const expectedGasPrice = baseFee + offset; // 31 gwei
    const rawFee = 100_000_000_000_000n;

    // readContract dispatches: vault.vrfGasPriceOffset → offset, coordinator.estimateRequestRandomFee → rawFee
    const readContract = vi.fn(async (args: { address: string; functionName: string }) => {
      if (args.functionName === 'vrfGasPriceOffset') return offset;
      if (args.functionName === 'estimateRequestRandomFee') return rawFee;
      throw new Error(`unexpected readContract call: ${args.functionName}`);
    });
    const publicClient = makePublicClient({
      getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: baseFee }),
      readContract,
    });
    const { creator } = buildCreator({ publicClient });

    await creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);

    // vrfGasPriceOffset must be read from the VAULT address (immutable per impl bytecode).
    expect(readContract).toHaveBeenCalledWith(
      expect.objectContaining({ address: VAULT_ADDRESS, functionName: 'vrfGasPriceOffset' }),
    );
    // estimateRequestRandomFee must be called with the V4 formula: baseFee + offset.
    expect(readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: VRF_ADDRESS,
        functionName: 'estimateRequestRandomFee',
        args: [VRF_CALLBACK_GAS_LIMIT, expectedGasPrice],
      }),
    );
  });

  // ── 5b. gasPrice tracks admin tuning of vrfGasPriceOffset ──────────────
  it('5b — when admin raises vrfGasPriceOffset to 100 gwei, gasPrice tracks the new value', async () => {
    const baseFee = 1_000_000_000n;
    const offset = 100_000_000_000n; // 100 gwei
    const expectedGasPrice = baseFee + offset;
    const readContract = vi.fn(async (args: { functionName: string }) => {
      if (args.functionName === 'vrfGasPriceOffset') return offset;
      return 100_000_000_000_000n;
    });
    const publicClient = makePublicClient({
      getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: baseFee }),
      readContract,
    });
    const { creator } = buildCreator({ publicClient });

    await creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);

    expect(readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: 'estimateRequestRandomFee',
        args: [VRF_CALLBACK_GAS_LIMIT, expectedGasPrice],
      }),
    );
  });

  // ── 5c. baseFee fallback is L2-aware (1 gwei, not the legacy 20 gwei) ──
  it('5c — when getBlock returns no baseFeePerGas, falls back to 1 gwei (L2 default)', async () => {
    const offset = 30_000_000_000n;
    const expectedGasPrice = 1_000_000_000n + offset; // 1 gwei fallback + 30 gwei offset
    const readContract = vi.fn(async (args: { functionName: string }) => {
      if (args.functionName === 'vrfGasPriceOffset') return offset;
      return 100_000_000_000_000n;
    });
    const publicClient = makePublicClient({
      getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: undefined }),
      readContract,
    });
    const { creator } = buildCreator({ publicClient });

    await creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);

    expect(readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: 'estimateRequestRandomFee',
        args: [VRF_CALLBACK_GAS_LIMIT, expectedGasPrice],
      }),
    );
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

  // ── 15. VRF lock serialization ──────────────────────────────────────
  it('15 — VRF lock serialization: two concurrent createDuel calls, second waits for first', async () => {
    vi.useFakeTimers();
    try {
      const executionOrder: string[] = [];
      let writeCount = 0;

      const publicClient = makePublicClient({
        simulateContract: vi.fn().mockResolvedValue({ request: { to: VAULT_ADDRESS, data: '0x' } }),
        waitForTransactionReceipt: vi.fn().mockImplementation(async () => {
          await new Promise((r) => setTimeout(r, 50));
          return { status: 'success', blockNumber: 100n };
        }),
      });

      const walletClient = makeWalletClient();
      (walletClient.writeContract as ReturnType<typeof vi.fn>).mockImplementation(async () => {
        writeCount++;
        const id = writeCount;
        executionOrder.push(`write:${id}`);
        return `0x${id.toString(16).padStart(64, '0')}` as `0x${string}`;
      });

      const cfg = makeCfg({ testnetVrfAddress: TESTNET_VRF_ADDRESS });
      const nonceQueue = makeNonceQueue();
      const creator = new DuelCreator(walletClient, publicClient, nonceQueue as unknown as import('../operator/nonce-queue.js').NonceQueue, cfg);

      // Launch two duels concurrently — VRF lock should serialize them
      const p1 = creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);
      const p2 = creator.createDuel(
        '0x6666666666666666666666666666666666666666' as `0x${string}`,
        '0x7777777777777777777777777777777777777777' as `0x${string}`,
        COIN_FLIP,
        1,
      );

      await vi.advanceTimersByTimeAsync(30_000);
      await Promise.all([p1, p2]);

      // With VRF lock, duel1's writes (createDuel+fulfillPending) must complete
      // before duel2's writes begin. Expected order: write:1, write:2, write:3, write:4
      expect(executionOrder.length).toBe(4);
      const duel1LastWrite = executionOrder.indexOf('write:2');
      const duel2FirstWrite = executionOrder.indexOf('write:3');
      expect(duel1LastWrite).toBeLessThan(duel2FirstWrite);
    } finally {
      vi.useRealTimers();
    }
  });

  // ── 16. VRF fulfillment after cancel — no-op (DuelNotActive) ─────────
  it('16 — emergencyCancel after duel already cancelled on-chain returns already_handled', async () => {
    // Scenario: VRF fulfillment arrives after someone already cancelled the duel.
    // emergencyCancel hits DuelNotActive revert → should return { status: 'already_handled' }.
    const publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: DuelNotActive')),
    });
    const { creator } = buildCreator({ publicClient });

    const result = await creator.emergencyCancel(DUEL_ID);
    expect(result).toEqual({ status: 'already_handled' });
    // wideLogger should NOT log a failure for this expected case
    expect(wideLogger.operatorTx).not.toHaveBeenCalled();
  });

  // ── 17. emergencyCancel when duel already cancelled — idempotent ──────
  it('17 — double emergencyCancel on same duel: both return already_handled', async () => {
    const publicClient = makePublicClient({
      simulateContract: vi.fn().mockRejectedValue(new Error('reverted: DuelNotActive')),
    });
    const { creator } = buildCreator({ publicClient });

    const [r1, r2] = await Promise.all([
      creator.emergencyCancel(DUEL_ID),
      creator.emergencyCancel(DUEL_ID + 1n),
    ]);

    expect(r1).toEqual({ status: 'already_handled' });
    expect(r2).toEqual({ status: 'already_handled' });
  });

  // ── 18. Race: cancel and VRF in rapid succession ──────────────────────
  it('18 — race: cancelDuel succeeds then emergencyCancel sees DuelNotActive', async () => {
    // Simulates the race where cancelDuel goes through first, then
    // emergencyCancel arrives and the duel is already cancelled on-chain.
    const publicClient = makePublicClient({
      simulateContract: vi
        .fn()
        // First call: cancelDuel succeeds
        .mockResolvedValueOnce({ request: { to: VAULT_ADDRESS, data: '0x' } })
        // Second call: emergencyCancel → DuelNotActive (duel already cancelled)
        .mockRejectedValueOnce(new Error('reverted: DuelNotActive')),
    });
    const { creator } = buildCreator({ publicClient });

    const cancelResult = await creator.cancelDuel(DUEL_ID);
    expect(cancelResult).toBe(TX_HASH);

    const emergResult = await creator.emergencyCancel(DUEL_ID);
    expect(emergResult).toEqual({ status: 'already_handled' });
  });

  // ── 19. emergencyCancel too_early then later already_handled ──────────
  it('19 — emergencyCancel too_early first, then already_handled after duel resolves', async () => {
    // First attempt: not enough blocks elapsed → too_early
    // Second attempt: duel resolved via VRF in between → DuelNotActive
    const publicClient = makePublicClient({
      simulateContract: vi
        .fn()
        .mockRejectedValueOnce(new Error('reverted: EmergencyCancelTooEarly'))
        .mockRejectedValueOnce(new Error('reverted: DuelNotActive')),
    });
    const { creator } = buildCreator({ publicClient });

    const r1 = await creator.emergencyCancel(DUEL_ID);
    expect(r1).toEqual({ status: 'too_early' });

    const r2 = await creator.emergencyCancel(DUEL_ID);
    expect(r2).toEqual({ status: 'already_handled' });
  });

  // ── VFF.1–VFF.4: estimateVrfFee vault fallback cascade ──────────────────

  // VFF.1 — estimateRequestRandomFee returns 0n → reads vault.vrfFeeFallback instead
  it('VFF.1 — estimateVrfFee: coordinator returns 0n → reads vault.vrfFeeFallback', async () => {
    const vaultFallback = parseEther('0.5');
    const readContract = vi.fn(async (args: { address: string; functionName: string }) => {
      if (args.functionName === 'vrfGasPriceOffset') return 30_000_000_000n;
      if (args.functionName === 'estimateRequestRandomFee') return 0n; // coordinator returns 0
      if (args.functionName === 'vrfFeeFallback') return vaultFallback;
      throw new Error(`unexpected: ${args.functionName}`);
    });
    const publicClient = makePublicClient({ readContract });
    const { creator } = buildCreator({ publicClient });

    await creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);

    // Must have read vrfFeeFallback from vault (cascaded due to 0n estimate)
    expect(readContract).toHaveBeenCalledWith(
      expect.objectContaining({ address: VAULT_ADDRESS, functionName: 'vrfFeeFallback' }),
    );
    // Value sent must equal vault fallback (no buffer applied to fallback)
    const simCall = (publicClient.simulateContract as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(simCall.value).toBe(vaultFallback);
    expect(logger.warn).toHaveBeenCalledWith(
      'vrf:fee_estimation_zero',
      expect.objectContaining({ cascade: 'vault_fallback' }),
    );
  });

  // VFF.2 — estimateRequestRandomFee throws → reads vault.vrfFeeFallback instead of VRF_FEE_FALLBACK_CONST
  it('VFF.2 — estimateVrfFee: coordinator throws → reads vault.vrfFeeFallback (not const)', async () => {
    const vaultFallback = parseEther('0.75');
    const readContract = vi.fn(async (args: { address: string; functionName: string }) => {
      if (args.functionName === 'vrfGasPriceOffset') return 30_000_000_000n;
      if (args.functionName === 'estimateRequestRandomFee') throw new Error('RPC timeout');
      if (args.functionName === 'vrfFeeFallback') return vaultFallback;
      throw new Error(`unexpected: ${args.functionName}`);
    });
    const publicClient = makePublicClient({ readContract });
    const { creator } = buildCreator({ publicClient });

    await creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);

    expect(readContract).toHaveBeenCalledWith(
      expect.objectContaining({ address: VAULT_ADDRESS, functionName: 'vrfFeeFallback' }),
    );
    const simCall = (publicClient.simulateContract as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(simCall.value).toBe(vaultFallback);
    expect(logger.warn).toHaveBeenCalled();
  });

  // VFF.3 — coordinator returns 0n AND vault.vrfFeeFallback also returns 0n → VRF_FEE_FALLBACK_CONST
  it('VFF.3 — estimateVrfFee: coordinator 0n + vault returns 0n → VRF_FEE_FALLBACK_CONST', async () => {
    const readContract = vi.fn(async (args: { address: string; functionName: string }) => {
      if (args.functionName === 'vrfGasPriceOffset') return 30_000_000_000n;
      if (args.functionName === 'estimateRequestRandomFee') return 0n;
      if (args.functionName === 'vrfFeeFallback') return 0n; // vault also returns 0
      throw new Error(`unexpected: ${args.functionName}`);
    });
    const publicClient = makePublicClient({ readContract });
    const { creator } = buildCreator({ publicClient });

    await creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);

    const simCall = (publicClient.simulateContract as ReturnType<typeof vi.fn>).mock.calls[0][0];
    // Must use hardcoded const when both cascade steps fail
    expect(simCall.value).toBe(parseEther('0.5'));
    expect(logger.warn).toHaveBeenCalledTimes(2); // once for 0n, once for vault also 0
  });

  // VFF.4 — coordinator throws AND vault.vrfFeeFallback throws → VRF_FEE_FALLBACK_CONST
  it('VFF.4 — estimateVrfFee: coordinator throws + vault throws → VRF_FEE_FALLBACK_CONST', async () => {
    const readContract = vi.fn(async (args: { address: string; functionName: string }) => {
      if (args.functionName === 'vrfGasPriceOffset') return 30_000_000_000n;
      if (args.functionName === 'estimateRequestRandomFee') throw new Error('RPC down');
      if (args.functionName === 'vrfFeeFallback') throw new Error('vault RPC down');
      throw new Error(`unexpected: ${args.functionName}`);
    });
    const publicClient = makePublicClient({ readContract });
    const { creator } = buildCreator({ publicClient });

    await creator.createDuel(PLAYER1, PLAYER2, COIN_FLIP, 1);

    const simCall = (publicClient.simulateContract as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(simCall.value).toBe(parseEther('0.5'));
    expect(logger.warn).toHaveBeenCalled();
  });
});
