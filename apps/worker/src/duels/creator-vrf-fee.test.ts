/**
 * DuelCreator unit tests — VRF fee estimation (V4 formula + vault cascade).
 *
 * Tests the V4 gasPrice formula (tests 5a, 5b, 5c) and the vault
 * fallback cascade (VFF.1–VFF.4) for estimateVrfFee.
 *
 * These tests verify the fee VALUE that reaches the port's createDuel call,
 * NOT the internal viem calls of estimateVrfFee. The randomness port fakes the
 * fee estimation, so the tests verify the output is passed through correctly.
 *
 * VFF tests use the randomness adapter with mocked deps to verify logger.warn
 * is emitted during cascade.
 */

import type { PublicClient } from 'viem';
import { parseEther } from 'viem';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import {
  type RandomnessAdapterDeps,
  ViemRandomnessAdapter,
} from './adapters/viem-randomness-adapter.js';
import {
  makeCfg,
  VAULT_ADDRESS,
  VRF_ADDRESS,
  VRF_CALLBACK_GAS_LIMIT,
} from './creator-test-helpers.js';

// ── Test helpers ────────────────────────────────────────────────────────

function _buildRandomnessAdapter(cfg?: Config, publicClientOverrides?: Record<string, unknown>) {
  const publicClient = {
    getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 20_000_000_000n }),
    readContract: vi.fn().mockResolvedValue(100_000_000_000_000n),
    ...publicClientOverrides,
  } as unknown as PublicClient;

  const walletClient = {
    account: { address: `0x${'aa'.repeat(20)}` as `0x${string}` },
    writeContract: vi.fn().mockResolvedValue('0xabc'),
  } as const;

  const nonceQueue = {
    enqueue: vi.fn(async (_key: string, fn: (nonce: number) => Promise<unknown>) => fn(42)),
  } as unknown as import('../operator/nonce-queue.js').NonceQueue;

  const cfgObj = cfg ?? makeCfg();

  const adapter = new ViemRandomnessAdapter({
    publicClient,
    walletClient: walletClient as any,
    nonceQueue,
    cfg: cfgObj,
    account: walletClient.account,
  } as unknown as RandomnessAdapterDeps);

  return { adapter, publicClient, nonceQueue, cfg: cfgObj };
}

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

import { logger } from '../logger.js';

// ── Tests ───────────────────────────────────────────────────────────────
describe('DuelCreator — VRF fee estimation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    const publicClient = {
      getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: baseFee }),
      readContract,
    } as unknown as PublicClient;

    // Override randomness with an adapter that uses the mocked publicClient
    const cfg = makeCfg();
    const adapter = new ViemRandomnessAdapter({
      publicClient,
      walletClient: { account: { address: '0x123' } as any, writeContract: vi.fn() } as any,
      nonceQueue: { enqueue: vi.fn(async (_, fn) => fn(0)) } as any,
      cfg,
      account: { address: '0x123' } as any,
    } as unknown as import('./adapters/viem-randomness-adapter.js').RandomnessAdapterDeps);

    // Call estimateFee through the adapter to verify the cascade
    await adapter.estimateFee();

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
    const publicClient = {
      getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: baseFee }),
      readContract,
    } as unknown as PublicClient;

    const cfg = makeCfg();
    const adapter = new ViemRandomnessAdapter({
      publicClient,
      walletClient: { account: { address: '0x123' } as any, writeContract: vi.fn() } as any,
      nonceQueue: { enqueue: vi.fn(async (_, fn) => fn(0)) } as any,
      cfg,
      account: { address: '0x123' } as any,
    } as unknown as import('./adapters/viem-randomness-adapter.js').RandomnessAdapterDeps);

    await adapter.estimateFee();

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
    const publicClient = {
      getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: undefined }),
      readContract,
    } as unknown as PublicClient;

    const cfg = makeCfg();
    const adapter = new ViemRandomnessAdapter({
      publicClient,
      walletClient: { account: { address: '0x123' } as any, writeContract: vi.fn() } as any,
      nonceQueue: { enqueue: vi.fn(async (_, fn) => fn(0)) } as any,
      cfg,
      account: { address: '0x123' } as any,
    } as unknown as import('./adapters/viem-randomness-adapter.js').RandomnessAdapterDeps);

    await adapter.estimateFee();

    expect(readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: 'estimateRequestRandomFee',
        args: [VRF_CALLBACK_GAS_LIMIT, expectedGasPrice],
      }),
    );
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
    const publicClient = {
      readContract,
      getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 20_000_000_000n }),
    } as unknown as PublicClient;

    const cfg = makeCfg();
    const adapter = new ViemRandomnessAdapter({
      publicClient,
      walletClient: { account: { address: '0x123' } as any, writeContract: vi.fn() } as any,
      nonceQueue: { enqueue: vi.fn(async (_, fn) => fn(0)) } as any,
      cfg,
      account: { address: '0x123' } as any,
    } as unknown as import('./adapters/viem-randomness-adapter.js').RandomnessAdapterDeps);

    const fee = await adapter.estimateFee();

    // Must have read vrfFeeFallback from vault (cascaded due to 0n estimate)
    expect(readContract).toHaveBeenCalledWith(
      expect.objectContaining({ address: VAULT_ADDRESS, functionName: 'vrfFeeFallback' }),
    );
    // Fee should equal vault fallback
    expect(fee).toBe(vaultFallback);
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
    const publicClient = {
      readContract,
      getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 20_000_000_000n }),
    } as unknown as PublicClient;

    const cfg = makeCfg();
    const adapter = new ViemRandomnessAdapter({
      publicClient,
      walletClient: { account: { address: '0x123' } as any, writeContract: vi.fn() } as any,
      nonceQueue: { enqueue: vi.fn(async (_, fn) => fn(0)) } as any,
      cfg,
      account: { address: '0x123' } as any,
    } as unknown as import('./adapters/viem-randomness-adapter.js').RandomnessAdapterDeps);

    const fee = await adapter.estimateFee();

    expect(readContract).toHaveBeenCalledWith(
      expect.objectContaining({ address: VAULT_ADDRESS, functionName: 'vrfFeeFallback' }),
    );
    expect(fee).toBe(vaultFallback);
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
    const publicClient = {
      readContract,
      getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 20_000_000_000n }),
    } as unknown as PublicClient;

    const cfg = makeCfg();
    const adapter = new ViemRandomnessAdapter({
      publicClient,
      walletClient: { account: { address: '0x123' } as any, writeContract: vi.fn() } as any,
      nonceQueue: { enqueue: vi.fn(async (_, fn) => fn(0)) } as any,
      cfg,
      account: { address: '0x123' } as any,
    } as unknown as import('./adapters/viem-randomness-adapter.js').RandomnessAdapterDeps);

    const fee = await adapter.estimateFee();

    // Must use hardcoded const when both cascade steps fail
    expect(fee).toBe(parseEther('0.5'));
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
    const publicClient = {
      readContract,
      getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 20_000_000_000n }),
    } as unknown as PublicClient;

    const cfg = makeCfg();
    const adapter = new ViemRandomnessAdapter({
      publicClient,
      walletClient: { account: { address: '0x123' } as any, writeContract: vi.fn() } as any,
      nonceQueue: { enqueue: vi.fn(async (_, fn) => fn(0)) } as any,
      cfg,
      account: { address: '0x123' } as any,
    } as unknown as import('./adapters/viem-randomness-adapter.js').RandomnessAdapterDeps);

    const fee = await adapter.estimateFee();

    expect(fee).toBe(parseEther('0.5'));
    expect(logger.warn).toHaveBeenCalled();
  });
});
