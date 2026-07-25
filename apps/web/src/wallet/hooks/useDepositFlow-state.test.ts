import { act, renderHook } from '@testing-library/react';
import { parseUnits } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks — vi.mock calls are hoisted before imports
// ---------------------------------------------------------------------------

const mockWriteApprove = vi.fn();
const mockWriteDeposit = vi.fn();
const mockRefetchAllowance = vi.fn();

vi.mock('wagmi', () => ({
  useAccount: vi.fn(),
  usePublicClient: vi.fn(),
  useWriteContract: vi.fn(),
  useReadContract: vi.fn(),
}));

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: vi.fn(),
}));

vi.mock('@/contracts/addresses', () => ({
  USDC_ADDRESS: '0x0b7007c13325c48911f73a2dad5fa5dcbf808adc' as `0x${string}`,
  VAULT_ADDRESS: '0x1234567890123456789012345678901234567890' as `0x${string}`,
  USDC_DECIMALS: 6,
  CHAIN_ID: 2020,
}));

vi.mock('@/wallet/hooks/usePlayerBalance', () => ({
  isPlayerBalanceQuery: vi.fn(() => true),
  isUsdcBalanceQuery: vi.fn(() => true),
  isAllowanceQuery: vi.fn(() => true),
}));

vi.mock('@/wallet/lib/parse-errors', () => ({
  parseWriteError: vi.fn((err: unknown) => {
    if (err instanceof Error) {
      if (err.message.includes('User rejected')) return 'Transacción cancelada por el usuario';
      if (err.message.includes('reverted')) return 'Transacción revertida';
    }
    return 'Error desconocido. Intenta nuevamente.';
  }),
}));

import { useQueryClient } from '@tanstack/react-query';
import { useAccount, usePublicClient, useReadContract, useWriteContract } from 'wagmi';
import { useDepositFlow } from '@/wallet/hooks/useDepositFlow';
import {
  ADDRESS,
  APPROVE_TX,
  createDepositReceipt,
  createMockPublicClient,
  createMockQueryClient,
  DEPOSIT_TX,
} from './useDepositFlow-test-helpers.js';

const mockedUseAccount = vi.mocked(useAccount);
const mockedUsePublicClient = vi.mocked(usePublicClient);
const mockedUseWriteContract = vi.mocked(useWriteContract);
const mockedUseReadContract = vi.mocked(useReadContract);
const mockedUseQueryClient = vi.mocked(useQueryClient);

// ---------------------------------------------------------------------------
// setupDefaultMocks — duplicated here (cannot be shared: closes over module-level vi.fn refs)
// ---------------------------------------------------------------------------

// Track useWriteContract call order to return approve vs deposit mocks
let writeContractCallCount: number;

function setupDefaultMocks(overrides?: {
  address?: `0x${string}` | undefined;
  publicClient?: ReturnType<typeof createMockPublicClient> | undefined | null;
  queryClient?: ReturnType<typeof createMockQueryClient>;
  currentAllowance?: bigint;
  usdcBalance?: bigint;
}) {
  const hasPublicClientOverride = overrides !== undefined && 'publicClient' in overrides;
  const publicClient = hasPublicClientOverride ? overrides?.publicClient : createMockPublicClient();
  const queryClient = overrides?.queryClient ?? createMockQueryClient();

  const hasAddressOverride = overrides !== undefined && 'address' in overrides;
  mockedUseAccount.mockReturnValue({
    address: hasAddressOverride ? overrides?.address : ADDRESS,
  } as ReturnType<typeof useAccount>);

  mockedUsePublicClient.mockReturnValue(
    publicClient as unknown as ReturnType<typeof usePublicClient>,
  );

  writeContractCallCount = 0;
  mockedUseWriteContract.mockImplementation(() => {
    writeContractCallCount++;
    if (writeContractCallCount % 2 === 1) {
      return { writeContractAsync: mockWriteApprove } as unknown as ReturnType<
        typeof useWriteContract
      >;
    }
    return { writeContractAsync: mockWriteDeposit } as unknown as ReturnType<
      typeof useWriteContract
    >;
  });

  mockedUseReadContract.mockImplementation(((config: { functionName?: string }) => {
    if (config?.functionName === 'allowance') {
      return {
        data: overrides?.currentAllowance ?? 0n,
        error: null,
        refetch: mockRefetchAllowance,
      };
    }
    // balanceOf
    return {
      data: overrides?.usdcBalance ?? 100_000_000n, // 100 USDC default
      error: null,
    };
  }) as unknown as typeof useReadContract);

  mockedUseQueryClient.mockReturnValue(queryClient as unknown as ReturnType<typeof useQueryClient>);

  return { publicClient, queryClient };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useDepositFlow — state transitions', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    writeContractCallCount = 0;
    mockWriteApprove.mockReset();
    mockWriteDeposit.mockReset();
    mockRefetchAllowance.mockReset();
    // Default: refetchAllowance returns 0 (needs approve)
    mockRefetchAllowance.mockResolvedValue({ data: 0n });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('isBusy true during flow steps', async () => {
    const { publicClient } = setupDefaultMocks();
    const amount = parseUnits('5', 6);
    const receipt = createDepositReceipt(ADDRESS, amount);

    // Deferred promises to control timing
    let resolveApprove!: (value: `0x${string}`) => void;
    const approvePromise = new Promise<`0x${string}`>((r) => {
      resolveApprove = r;
    });
    mockWriteApprove.mockReturnValue(approvePromise);

    let resolveApproveReceipt!: (value: unknown) => void;
    const approveReceiptPromise = new Promise((r) => {
      resolveApproveReceipt = r;
    });

    let resolveDeposit!: (value: `0x${string}`) => void;
    const depositPromise = new Promise<`0x${string}`>((r) => {
      resolveDeposit = r;
    });
    mockWriteDeposit.mockReturnValue(depositPromise);

    let resolveDepositReceipt!: (value: unknown) => void;
    const depositReceiptPromise = new Promise((r) => {
      resolveDepositReceipt = r;
    });

    // biome-ignore lint/style/noNonNullAssertion: test assertion — publicClient existence verified by test setup
    (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>)
      .mockReturnValueOnce(approveReceiptPromise)
      .mockReturnValueOnce(depositReceiptPromise);

    const { result } = renderHook(() => useDepositFlow());

    // Start deposit without awaiting
    let depositPromiseDone = false;
    act(() => {
      result.current.deposit('5').then(() => {
        depositPromiseDone = true;
      });
    });

    // Allow microtasks to flush
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.isBusy).toBe(true);
    expect(['checking', 'approving']).toContain(result.current.step);

    // Resolve approve write
    await act(async () => {
      resolveApprove(APPROVE_TX);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.isBusy).toBe(true);
    expect(result.current.step).toBe('approve-confirming');

    // Resolve approve receipt
    await act(async () => {
      resolveApproveReceipt({ status: 'success', logs: [] });
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.isBusy).toBe(true);
    expect(result.current.step).toBe('depositing');

    // Resolve deposit write
    await act(async () => {
      resolveDeposit(DEPOSIT_TX);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.isBusy).toBe(true);
    expect(result.current.step).toBe('deposit-confirming');

    // Resolve deposit receipt → done
    await act(async () => {
      resolveDepositReceipt(receipt);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.step).toBe('done');
    expect(result.current.isBusy).toBe(false);
    expect(depositPromiseDone).toBe(true);
  });
});
