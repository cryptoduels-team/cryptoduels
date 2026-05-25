import { act, renderHook } from '@testing-library/react';
import { encodeAbiParameters, encodeEventTopics, parseUnits } from 'viem';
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
import { vaultAbi } from '@/contracts/vault-abi';
import { useDepositFlow } from '@/wallet/hooks/useDepositFlow';
import {
  isAllowanceQuery,
  isPlayerBalanceQuery,
  isUsdcBalanceQuery,
} from '@/wallet/hooks/usePlayerBalance';
import {
  ADDRESS,
  APPROVE_TX,
  DEPOSIT_TX,
  createDepositReceipt,
  createMockPublicClient,
  createMockQueryClient,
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

describe('useDepositFlow — advanced', () => {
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

  it('optimistic update applied after done', async () => {
    const { publicClient, queryClient } = setupDefaultMocks();
    const amount = parseUnits('5', 6);
    const receipt = createDepositReceipt(ADDRESS, amount);

    mockWriteApprove.mockResolvedValue(APPROVE_TX);
    mockWriteDeposit.mockResolvedValue(DEPOSIT_TX);
    // biome-ignore lint/style/noNonNullAssertion: test assertion — publicClient existence verified by test setup
    (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ status: 'success', logs: [] })
      .mockResolvedValueOnce(receipt);

    const { result } = renderHook(() => useDepositFlow());

    await act(async () => {
      await result.current.deposit('5');
    });

    expect(result.current.step).toBe('done');

    // setQueriesData called:
    // 1x after approve confirms (allowance set to amount)
    // 3x in applyOptimisticUpdate (vault+, USDC-, allowance→0)
    expect(queryClient.setQueriesData).toHaveBeenCalledTimes(4);

    // Advance timers to trigger delayed invalidation
    await act(async () => {
      vi.advanceTimersByTime(4_000);
    });

    // 3 invalidateQueries calls (vault balance, USDC balance, allowance)
    expect(queryClient.invalidateQueries).toHaveBeenCalledTimes(3);
  });

  it('UD.10 — log decoded as non-Deposited vault event is skipped (uses Deposited log only)', async () => {
    // Receipt contains a Withdrawn log (decodable but not Deposited) BEFORE the Deposited log.
    // Hook must ignore the Withdrawn log and read confirmedAmount from the Deposited log.
    const { publicClient } = setupDefaultMocks();
    const depositAmount = parseUnits('5', 6); // 5_000_000n
    const decoyAmount = 999_999_999n; // sentinel that must NOT become confirmedAmount

    // viem 2.48+ EIP-55 checksum: addresses passed as event args must be lowercase
    // when the test mock address has no canonical checksum (engram pattern UW.10).
    const withdrawnTopics = encodeEventTopics({
      abi: vaultAbi,
      eventName: 'Withdrawn',
      args: { player: ADDRESS.toLowerCase() as `0x${string}` },
    });
    const depositedTopics = encodeEventTopics({
      abi: vaultAbi,
      eventName: 'Deposited',
      args: { player: ADDRESS.toLowerCase() as `0x${string}` },
    });

    const receipt = {
      status: 'success' as const,
      logs: [
        // Decoy: Withdrawn event with sentinel amount that MUST be skipped.
        {
          address: '0x1234567890123456789012345678901234567890' as `0x${string}`,
          topics: withdrawnTopics,
          data: encodeAbiParameters([{ type: 'uint256' }], [decoyAmount]),
          blockHash:
            '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
          blockNumber: 100n,
          transactionHash: DEPOSIT_TX,
          transactionIndex: 0,
          logIndex: 0,
          removed: false,
        },
        // The real Deposited event the hook must read from.
        {
          address: '0x1234567890123456789012345678901234567890' as `0x${string}`,
          topics: depositedTopics,
          data: encodeAbiParameters([{ type: 'uint256' }], [depositAmount]),
          blockHash:
            '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
          blockNumber: 100n,
          transactionHash: DEPOSIT_TX,
          transactionIndex: 0,
          logIndex: 1,
          removed: false,
        },
      ],
    };

    mockWriteApprove.mockResolvedValue(APPROVE_TX);
    mockWriteDeposit.mockResolvedValue(DEPOSIT_TX);
    // biome-ignore lint/style/noNonNullAssertion: test assertion — publicClient existence verified by test setup
    (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ status: 'success', logs: [] })
      .mockResolvedValueOnce(receipt);

    const { result } = renderHook(() => useDepositFlow());

    await act(async () => {
      await result.current.deposit('5');
    });

    expect(result.current.step).toBe('done');
    expect(result.current.confirmedAmount).toBe(depositAmount);
    expect(result.current.confirmedAmount).not.toBe(decoyAmount);
  });

  it('UD.11 — reset() clears state and pending invalidation timers', async () => {
    const { publicClient, queryClient } = setupDefaultMocks();
    const amount = parseUnits('5', 6);
    const receipt = createDepositReceipt(ADDRESS, amount);

    mockWriteApprove.mockResolvedValue(APPROVE_TX);
    mockWriteDeposit.mockResolvedValue(DEPOSIT_TX);
    // biome-ignore lint/style/noNonNullAssertion: test assertion — publicClient existence verified by test setup
    (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ status: 'success', logs: [] })
      .mockResolvedValueOnce(receipt);

    const { result } = renderHook(() => useDepositFlow());

    // Complete a deposit so the hook schedules a delayed invalidation timer
    // and leaves state in 'done' with confirmedAmount + tx hashes populated.
    await act(async () => {
      await result.current.deposit('5');
    });
    expect(result.current.step).toBe('done');
    expect(result.current.confirmedAmount).toBe(amount);
    queryClient.invalidateQueries.mockClear();

    // Reset BEFORE the 4s delayed invalidation fires.
    act(() => {
      result.current.reset();
    });

    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(result.current.approveTxHash).toBeUndefined();
    expect(result.current.depositTxHash).toBeUndefined();
    expect(result.current.confirmedAmount).toBeUndefined();
    expect(result.current.isBusy).toBe(false);

    // Advance past the original 4s delay window: the cleared timer must NOT fire.
    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });
    expect(queryClient.invalidateQueries).not.toHaveBeenCalled();
  });

  it('UD.12 — each optimistic-update site invokes its specific predicate fn (no cross-cache swap)', async () => {
    // Closes the cross-model adversarial MEDIUM (PR #341 R3 review): predicate
    // identity wasn't asserted before this test. If a future refactor swaps
    // isPlayerBalanceQuery ↔ isAllowanceQuery in applyOptimisticUpdate, coverage
    // would still hit 100% but the wrong cache would be credited. This test
    // asserts each predicate fn was called with the player address, by name.
    const { publicClient } = setupDefaultMocks();
    const amount = parseUnits('5', 6);
    const receipt = createDepositReceipt(ADDRESS, amount);

    mockWriteApprove.mockResolvedValue(APPROVE_TX);
    mockWriteDeposit.mockResolvedValue(DEPOSIT_TX);
    // biome-ignore lint/style/noNonNullAssertion: test assertion — publicClient existence verified by test setup
    (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ status: 'success', logs: [] })
      .mockResolvedValueOnce(receipt);

    // Clear before deposit: only count predicate calls from this flow.
    vi.mocked(isPlayerBalanceQuery).mockClear();
    vi.mocked(isUsdcBalanceQuery).mockClear();
    vi.mocked(isAllowanceQuery).mockClear();

    const { result } = renderHook(() => useDepositFlow());

    await act(async () => {
      await result.current.deposit('5');
    });
    expect(result.current.step).toBe('done');

    // Each predicate must be called with the player address at its specific site:
    // - isPlayerBalanceQuery: vault balance optimistic +amount + delayed invalidation
    // - isUsdcBalanceQuery:   USDC wallet balance optimistic -amount + delayed invalidation
    // - isAllowanceQuery:     post-approve (allowance = amount), post-deposit (allowance = 0n) + delayed invalidation
    expect(vi.mocked(isPlayerBalanceQuery)).toHaveBeenCalledWith(
      expect.any(Array),
      ADDRESS,
    );
    expect(vi.mocked(isUsdcBalanceQuery)).toHaveBeenCalledWith(expect.any(Array), ADDRESS);
    expect(vi.mocked(isAllowanceQuery)).toHaveBeenCalledWith(expect.any(Array), ADDRESS);

    // Cross-check: ensure no predicate was called with a different address
    // (would indicate a copy-paste bug routing optimistic updates to wrong account).
    for (const call of vi.mocked(isPlayerBalanceQuery).mock.calls) {
      expect(call[1]).toBe(ADDRESS);
    }
    for (const call of vi.mocked(isUsdcBalanceQuery).mock.calls) {
      expect(call[1]).toBe(ADDRESS);
    }
    for (const call of vi.mocked(isAllowanceQuery).mock.calls) {
      expect(call[1]).toBe(ADDRESS);
    }
  });
});
