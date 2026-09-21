import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockUseSimulateContract = vi.fn();
const mockUseWriteContract = vi.fn();

vi.mock('wagmi', () => ({
  useSimulateContract: (...args: unknown[]) => mockUseSimulateContract(...args),
  useWriteContract: (...args: unknown[]) => mockUseWriteContract(...args),
}));

vi.mock('viem', () => ({
  erc20Abi: [],
}));

vi.mock('@/contracts/addresses', () => ({
  USDC_ADDRESS: '0xusdc0000000000000000000000000000000000000' as const,
  VAULT_ADDRESS: '0xvault000000000000000000000000000000000000' as const,
  CHAIN_ID: 2020,
}));

import { useSimulateWrite } from './use-simulate-write';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const PLAYER = '0xplayer000000000000000000000000000000000000' as const;
const AMOUNT = 1_000_000n;

function mockSimulateReturn(
  overrides: Partial<{
    data: unknown;
    error: unknown;
    isLoading: boolean;
    isError: boolean;
  }> = {},
) {
  return {
    data: { request: { address: '0xusdc', abi: [], functionName: 'approve', args: [] } },
    error: null,
    isLoading: false,
    isError: false,
    ...overrides,
  };
}

function mockWriteReturn(
  overrides: Partial<{
    writeContract: ReturnType<typeof vi.fn>;
    isPending: boolean;
    error: unknown;
  }> = {},
) {
  return {
    writeContract: vi.fn(),
    isPending: false,
    error: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useSimulateWrite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseSimulateContract.mockReturnValue(mockSimulateReturn());
    mockUseWriteContract.mockReturnValue(mockWriteReturn());
  });

  it('SW.1: returns simulate request when args are valid', () => {
    const { result } = renderHook(() =>
      useSimulateWrite({
        address: '0xusdc0000000000000000000000000000000000000' as const,
        abi: [],
        functionName: 'approve',
        args: ['0xvault000000000000000000000000000000000000', AMOUNT],
        account: PLAYER,
      }),
    );

    // simulateRequest is the prepared tx request object (undefined if sim failed/disabled)
    expect(typeof result.current.simulateRequest).toBe('object');
    // The hook also exposes state and error tracking
    expect(typeof result.current.isSimulating).toBe('boolean');
  });

  it('SW.2: exposes simulation error when simulate fails', () => {
    const simError = new Error('execution reverted: ERC20: insufficient allowance');
    mockUseSimulateContract.mockReturnValue(
      mockSimulateReturn({ data: undefined, error: simError, isError: true }),
    );

    const { result } = renderHook(() =>
      useSimulateWrite({
        address: '0xusdc0000000000000000000000000000000000000' as const,
        abi: [],
        functionName: 'approve',
        args: ['0xvault000000000000000000000000000000000000', AMOUNT],
        account: PLAYER,
      }),
    );

    expect(result.current.simulateRequest).toBeUndefined();
    expect(result.current.simulateError).toBe(simError);
  });

  it('SW.3: disabled (no request) when account is undefined', () => {
    mockUseSimulateContract.mockReturnValue(mockSimulateReturn({ data: undefined }));

    const { result } = renderHook(() =>
      useSimulateWrite({
        address: '0xusdc0000000000000000000000000000000000000' as const,
        abi: [],
        functionName: 'approve',
        args: ['0xvault000000000000000000000000000000000000', AMOUNT],
        account: undefined,
      }),
    );

    expect(result.current.simulateRequest).toBeUndefined();
  });

  it('SW.4: passes through writeContract and isPending from useWriteContract', () => {
    const writeContract = vi.fn();
    mockUseWriteContract.mockReturnValue(mockWriteReturn({ writeContract, isPending: true }));

    const { result } = renderHook(() =>
      useSimulateWrite({
        address: '0xusdc0000000000000000000000000000000000000' as const,
        abi: [],
        functionName: 'approve',
        args: ['0xvault000000000000000000000000000000000000', AMOUNT],
        account: PLAYER,
      }),
    );

    expect(result.current.writeContract).toBe(writeContract);
    expect(result.current.isPending).toBe(true);
  });
});
