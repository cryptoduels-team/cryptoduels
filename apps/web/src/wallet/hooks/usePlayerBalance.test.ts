import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isAllowanceQuery, isPlayerBalanceQuery, isUsdcBalanceQuery } from './usePlayerBalance';

// --- Mocks for hook tests ---

const mockUseReadContract = vi.fn();
const _mockUseQueryClient = vi.fn();
const mockQueryClient = {
  invalidateQueries: vi.fn(),
  setQueryData: vi.fn(),
};

vi.mock('wagmi', () => ({
  useReadContract: (...args: unknown[]) => mockUseReadContract(...args),
}));

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => mockQueryClient,
}));

vi.mock('viem', () => ({
  formatUnits: (value: bigint, decimals: number) => {
    const divisor = 10n ** BigInt(decimals);
    const integerPart = value / divisor;
    const remainder = value % divisor;
    if (remainder === 0n) return integerPart.toString();
    const fracStr = remainder.toString().padStart(decimals, '0').replace(/0+$/, '');
    return `${integerPart}.${fracStr}`;
  },
}));

let mockVaultAddress: string | undefined = '0x1234567890123456789012345678901234567890';

vi.mock('@/contracts/addresses', () => ({
  get VAULT_ADDRESS() {
    return mockVaultAddress as `0x${string}` | undefined;
  },
  USDC_ADDRESS: '0x2222222222222222222222222222222222222222' as `0x${string}`,
  USDC_DECIMALS: 6,
  CHAIN_ID: 2020,
}));

const MOCK_USDC_ADDRESS = '0x2222222222222222222222222222222222222222' as `0x${string}`;

vi.mock('@/contracts/vault-abi', () => ({
  vaultAbi: [],
}));

// Must import AFTER mocks are declared
const { VAULT_ADDRESS } = await import('@/contracts/addresses');
const { usePlayerBalance } = await import('./usePlayerBalance');

const PLAYER = '0xABCDabcdABCDabcdABCDabcdABCDabcdABCDabcd' as `0x${string}`;
const OTHER = '0x1111111111111111111111111111111111111111' as `0x${string}`;

beforeEach(() => {
  vi.clearAllMocks();
  mockVaultAddress = '0x1234567890123456789012345678901234567890';
  mockUseReadContract.mockReturnValue({
    data: undefined,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  });
});

/**
 * Wagmi v2 readContract queryKey shape:
 *   ['readContract', { address, functionName, args, chainId, ... }]
 */

describe('isPlayerBalanceQuery', () => {
  it('returns true for a matching vault balances query key', () => {
    const queryKey = [
      'readContract',
      { address: VAULT_ADDRESS, functionName: 'balances', args: [PLAYER], chainId: 2020 },
    ] as const;
    expect(isPlayerBalanceQuery(queryKey, PLAYER)).toBe(true);
  });

  it('returns false when functionName is not balances', () => {
    const queryKey = [
      'readContract',
      { address: VAULT_ADDRESS, functionName: 'allowance', args: [PLAYER], chainId: 2020 },
    ] as const;
    expect(isPlayerBalanceQuery(queryKey, PLAYER)).toBe(false);
  });

  it('returns false for a malformed query key (too short)', () => {
    expect(isPlayerBalanceQuery(['readContract'] as readonly unknown[], PLAYER)).toBe(false);
  });
});

describe('isUsdcBalanceQuery', () => {
  it('returns true for a matching balanceOf query key', () => {
    const queryKey = [
      'readContract',
      {
        address: MOCK_USDC_ADDRESS,
        functionName: 'balanceOf',
        args: [PLAYER],
        chainId: 2020,
      },
    ] as const;
    expect(isUsdcBalanceQuery(queryKey, PLAYER)).toBe(true);
  });

  it('returns false when args contain a different wallet address', () => {
    const queryKey = [
      'readContract',
      {
        address: MOCK_USDC_ADDRESS,
        functionName: 'balanceOf',
        args: [OTHER],
        chainId: 2020,
      },
    ] as const;
    expect(isUsdcBalanceQuery(queryKey, PLAYER)).toBe(false);
  });
});

describe('isAllowanceQuery', () => {
  it('returns true for a matching allowance query key', () => {
    const queryKey = [
      'readContract',
      {
        address: MOCK_USDC_ADDRESS,
        functionName: 'allowance',
        args: [PLAYER, VAULT_ADDRESS],
        chainId: 2020,
      },
    ] as const;
    expect(isAllowanceQuery(queryKey, PLAYER)).toBe(true);
  });

  it('returns false when owner address differs', () => {
    const queryKey = [
      'readContract',
      {
        address: MOCK_USDC_ADDRESS,
        functionName: 'allowance',
        args: [OTHER, VAULT_ADDRESS],
        chainId: 2020,
      },
    ] as const;
    expect(isAllowanceQuery(queryKey, PLAYER)).toBe(false);
  });
});

// ─── usePlayerBalance hook behavior tests ────────────────────────────

describe('usePlayerBalance', () => {
  it('returns correct balance and formatted string when data is present (2-decimal fixed)', () => {
    mockUseReadContract.mockReturnValue({
      data: 5_000000n,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    const { result } = renderHook(() => usePlayerBalance(PLAYER));

    expect(result.current.balance).toBe(5_000000n);
    expect(result.current.formatted).toBe('5.00');
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.queryClient).toBe(mockQueryClient);
  });

  it('returns "0.00" formatted when no data (disconnected or loading)', () => {
    mockUseReadContract.mockReturnValue({
      data: undefined,
      isLoading: true,
      error: null,
      refetch: vi.fn(),
    });

    const { result } = renderHook(() => usePlayerBalance(undefined));

    expect(result.current.balance).toBeUndefined();
    expect(result.current.formatted).toBe('0.00');
    expect(result.current.isLoading).toBe(true);
  });

  it('returns "0.00" when balance reads as 0n (engram tech-debt/wallet-balance-zero-display)', () => {
    mockUseReadContract.mockReturnValue({
      data: 0n,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    const { result } = renderHook(() => usePlayerBalance(PLAYER));

    expect(result.current.balance).toBe(0n);
    expect(result.current.formatted).toBe('0.00');
  });

  it('truncates fractional part to 2 decimals (1_005_000n → "1.00", NOT rounded)', () => {
    mockUseReadContract.mockReturnValue({
      data: 1_005_000n,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    const { result } = renderHook(() => usePlayerBalance(PLAYER));

    expect(result.current.formatted).toBe('1.00');
  });

  it('passes correct config to useReadContract including refetchInterval', () => {
    mockUseReadContract.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    renderHook(() => usePlayerBalance(PLAYER));

    expect(mockUseReadContract).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: 'balances',
        args: [PLAYER],
        chainId: 2020,
        query: expect.objectContaining({
          enabled: true,
          refetchInterval: 10_000,
        }),
      }),
    );
  });

  it('disables query when address is undefined', () => {
    mockUseReadContract.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    renderHook(() => usePlayerBalance(undefined));

    expect(mockUseReadContract).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.objectContaining({
          enabled: false,
        }),
      }),
    );
  });
});
