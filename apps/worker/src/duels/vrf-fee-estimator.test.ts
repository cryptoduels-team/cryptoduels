/**
 * VRF fee estimator tests — floor enforcement, cascade fallback, buffer math.
 */

import { parseEther, parseGwei } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ── Set required env vars BEFORE importing config ────────────────────
const ORIGINAL_ENV = { ...process.env };
const TEST_ENV: Record<string, string> = {
  RONIN_RPC_URL: 'https://test-rpc.example.com',
  OPERATOR_PRIVATE_KEY: `0x${'ab'.repeat(32)}`,
  VAULT_ADDRESS: `0x${'11'.repeat(20)}`,
  USDC_ADDRESS: `0x${'22'.repeat(20)}`,
  VRF_ADDRESS: `0x${'33'.repeat(20)}`,
};

beforeEach(() => {
  for (const [key, value] of Object.entries(TEST_ENV)) {
    process.env[key] = value;
  }
});

afterEach(() => {
  for (const key of Object.keys(TEST_ENV)) {
    if (ORIGINAL_ENV[key] !== undefined) {
      process.env[key] = ORIGINAL_ENV[key];
    } else {
      delete process.env[key];
    }
  }
  vi.restoreAllMocks();
});

describe('vrf-fee-estimator', () => {
  describe('floor enforcement', () => {
    it('returns fee >= gasPrice * (callbackGasLimit + 500_000) when coordinator returns low value', async () => {
      const lowEstimate = parseGwei('5'); // 5 gwei — below floor
      const mockReadContract = vi
        .fn()
        .mockResolvedValueOnce(parseGwei('30')) // vrfGasPriceOffset
        .mockResolvedValueOnce(lowEstimate); // coordinator estimate

      const mockGetBlock = vi.fn().mockResolvedValue({
        baseFeePerGas: parseGwei('1'), // 1 gwei basefee
      });

      const { estimateVrfFee } = await import('./vrf-fee-estimator.js');
      const result = await estimateVrfFee(
        { readContract: mockReadContract, getBlock: mockGetBlock } as never,
        {
          vaultAddress: '0x1111111111111111111111111111111111111111',
          vrfAddress: '0x3333333333333333333333333333333333333333',
          vrfEstimatorGasPriceFloorGwei: 21,
        },
      );

      // Floor: gasPrice = basefee + offset = 1 gwei + 30 gwei = 31 gwei
      // Min fee = gasPrice * (callbackGasLimit + 500_000) = 31 gwei * 1_000_000 = 0.031 RON
      const minFee = parseGwei('31') * (500_000n + 500_000n);
      expect(result).toBeGreaterThanOrEqual(minFee);
    });

    it('uses VRF_ESTIMATOR_GAS_PRICE_FLOOR_GWEI env when set', async () => {
      process.env.VRF_ESTIMATOR_GAS_PRICE_FLOOR_GWEI = '25';

      const mockReadContract = vi
        .fn()
        .mockResolvedValueOnce(parseGwei('30')) // vrfGasPriceOffset
        .mockResolvedValueOnce(parseGwei('5')); // coordinator estimate (low)

      const mockGetBlock = vi.fn().mockResolvedValue({
        baseFeePerGas: parseGwei('1'),
      });

      const { estimateVrfFee } = await import('./vrf-fee-estimator.js');
      const result = await estimateVrfFee(
        { readContract: mockReadContract, getBlock: mockGetBlock } as never,
        {
          vaultAddress: '0x1111111111111111111111111111111111111111',
          vrfAddress: '0x3333333333333333333333333333333333333333',
          vrfEstimatorGasPriceFloorGwei: 25,
        },
      );

      // Floor gasPrice = 25 gwei (from env)
      // gasPrice = max(basefee + offset, floor) = max(31 gwei, 25 gwei) = 31 gwei
      // minFee = 31 gwei * 1_000_000 = 0.031 RON
      const floorGasPrice = parseGwei('25');
      const computedGasPrice = parseGwei('31');
      const effectiveGasPrice = computedGasPrice > floorGasPrice ? computedGasPrice : floorGasPrice;
      const minFee = effectiveGasPrice * 1_000_000n;
      expect(result).toBeGreaterThanOrEqual(minFee);
    });

    it('applies buffer on top of floor-enforced fee', async () => {
      const mockReadContract = vi
        .fn()
        .mockResolvedValueOnce(parseGwei('30')) // vrfGasPriceOffset
        .mockResolvedValueOnce(parseGwei('5')); // coordinator estimate (low)

      const mockGetBlock = vi.fn().mockResolvedValue({
        baseFeePerGas: parseGwei('1'),
      });

      const { estimateVrfFee } = await import('./vrf-fee-estimator.js');
      const result = await estimateVrfFee(
        { readContract: mockReadContract, getBlock: mockGetBlock } as never,
        {
          vaultAddress: '0x1111111111111111111111111111111111111111',
          vrfAddress: '0x3333333333333333333333333333333333333333',
          vrfEstimatorGasPriceFloorGwei: 21,
        },
      );

      // floor fee = 31 gwei * 1_000_000 = 0.031 RON
      // buffer = 150% (15000 BPS) => result should be floor * 1.5
      const floorFee = parseGwei('31') * 1_000_000n;
      const bufferedFloor = (floorFee * 15_000n) / 10_000n;
      expect(result).toBeGreaterThanOrEqual(bufferedFloor);
    });

    it('enforces gas price floor when computed gasPrice < floor (low offset scenario)', async () => {
      // baseFee=1gwei + offset=1gwei = 2gwei < floor=21gwei → floor is enforced
      const mockReadContract = vi
        .fn()
        .mockResolvedValueOnce(parseGwei('1')) // vrfGasPriceOffset (very low)
        .mockResolvedValueOnce(parseGwei('1')); // coordinator estimate (low)

      const mockGetBlock = vi.fn().mockResolvedValue({
        baseFeePerGas: parseGwei('1'),
      });

      const { estimateVrfFee } = await import('./vrf-fee-estimator.js');
      const result = await estimateVrfFee(
        { readContract: mockReadContract, getBlock: mockGetBlock } as never,
        {
          vaultAddress: '0x1111111111111111111111111111111111111111',
          vrfAddress: '0x3333333333333333333333333333333333333333',
          vrfEstimatorGasPriceFloorGwei: 21,
        },
      );

      // computedGasPrice = 1 + 1 = 2 gwei, floor = 21 gwei → gasPrice = 21 gwei
      // minFee = 21 gwei * 1_000_000 = 0.021 RON
      // buffered = 0.021 * 1.5 = 0.0315 RON
      const floorGasPrice = parseGwei('21');
      const minFee = floorGasPrice * (500_000n + 500_000n);
      const expectedBuffered = (minFee * 15_000n) / 10_000n;
      expect(result).toBe(expectedBuffered);
    });

    it('applies 150% buffer to coordinator fee when it exceeds minFee', async () => {
      // coordinator returns a HIGH fee (above floor), buffer applies directly
      const highCoordinatorFee = parseEther('1'); // 1 RON — clearly above minFee (0.031 RON)
      const mockReadContract = vi
        .fn()
        .mockResolvedValueOnce(parseGwei('30')) // vrfGasPriceOffset
        .mockResolvedValueOnce(highCoordinatorFee); // coordinator estimate

      const mockGetBlock = vi.fn().mockResolvedValue({
        baseFeePerGas: parseGwei('1'),
      });

      const { estimateVrfFee } = await import('./vrf-fee-estimator.js');
      const result = await estimateVrfFee(
        { readContract: mockReadContract, getBlock: mockGetBlock } as never,
        {
          vaultAddress: '0x1111111111111111111111111111111111111111',
          vrfAddress: '0x3333333333333333333333333333333333333333',
          vrfEstimatorGasPriceFloorGwei: 21,
        },
      );

      // coordinator fee = 1 RON > minFee (0.031 RON) → feeAfterFloor = coordinator fee
      // buffered = 1 RON * 150% = 1.5 RON
      const expectedBuffered = (highCoordinatorFee * 15_000n) / 10_000n;
      expect(result).toBe(expectedBuffered);
    });
  });

  describe('config keys', () => {
    it('VRF_CALLBACK_GAS_LIMIT defaults to 500_000', async () => {
      const { VRF_CALLBACK_GAS_LIMIT } = await import('./vrf-fee-estimator.js');
      expect(VRF_CALLBACK_GAS_LIMIT).toBe(500_000n);
    });

    it('VRF_FEE_BUFFER_BPS defaults to 15_000 (150%)', async () => {
      const { VRF_FEE_BUFFER_BPS } = await import('./vrf-fee-estimator.js');
      expect(VRF_FEE_BUFFER_BPS).toBe(15_000n);
    });

    it('VRF_FEE_FALLBACK_CONST defaults to 0.5 RON', async () => {
      const { VRF_FEE_FALLBACK_CONST } = await import('./vrf-fee-estimator.js');
      expect(VRF_FEE_FALLBACK_CONST).toBe(parseEther('0.5'));
    });
  });
});
