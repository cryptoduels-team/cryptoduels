import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockUseReadContract = vi.fn();

vi.mock('wagmi', () => ({
  useReadContract: (...args: unknown[]) => mockUseReadContract(...args),
}));

vi.mock('viem', () => ({
  erc20Abi: [],
  formatUnits: (value: bigint, decimals: number) => {
    const divisor = 10n ** BigInt(decimals);
    const integerPart = value / divisor;
    const remainder = value % divisor;
    if (remainder === 0n) return integerPart.toString();
    const fracStr = remainder.toString().padStart(decimals, '0').replace(/0+$/, '');
    return `${integerPart}.${fracStr}`;
  },
}));

let mockUsdcAddress: string | undefined = '0x0b7007c13325c48911f73a2dad5fa5dcbf808adc';

vi.mock('@/contracts/addresses', () => ({
  get USDC_ADDRESS() {
    return mockUsdcAddress as `0x${string}` | undefined;
  },
  USDC_DECIMALS: 6,
  CHAIN_ID: 2020,
}));

import { useUsdcBalance } from './useUsdcBalance';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useUsdcBalance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUsdcAddress = '0x0b7007c13325c48911f73a2dad5fa5dcbf808adc';
    mockUseReadContract.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });
  });

  it('returns formatted balance when connected', () => {
    mockUseReadContract.mockReturnValue({
      data: 1_000_000n,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    const { result } = renderHook(() =>
      useUsdcBalance('0x1234567890123456789012345678901234567890'),
    );

    expect(result.current.balance).toBe(1_000_000n);
    expect(result.current.formatted).toBe('1');
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("returns '0' formatted when address is undefined", () => {
    mockUseReadContract.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    const { result } = renderHook(() => useUsdcBalance(undefined));

    expect(result.current.balance).toBeUndefined();
    expect(result.current.formatted).toBe('0');
  });

  it('disabled when USDC_ADDRESS is empty', () => {
    mockUsdcAddress = '';

    mockUseReadContract.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    renderHook(() =>
      useUsdcBalance('0x1234567890123456789012345678901234567890'),
    );

    // Verify that useReadContract was called with enabled: false
    expect(mockUseReadContract).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.objectContaining({ enabled: false }),
      }),
    );
  });
});
