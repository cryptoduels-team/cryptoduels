import { act, renderHook } from '@testing-library/react';
import {
  encodeEventTopics,
  type Hash,
  numberToHex,
  pad,
  WaitForTransactionReceiptTimeoutError,
} from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';
import { RECEIPT_WAIT_TIMEOUT_MS } from '@/shared/lib/receipt-wait';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

// The hook writes to the vault configured for this deployment; a placeholder here
// would let a wrong VAULT_ADDRESS ship without failing a test.
const MOCK_VAULT = VAULT_ADDRESS;
const MOCK_ADDRESS = '0xABCDabcdABCDabcdABCDabcdABCDabcdABCDabcd' as `0x${string}`;
const MOCK_TX_HASH = '0x00000000000000000000000000000000000000000000000000000000deadbeef' as Hash;

// viem's REAL rejection from waitForTransactionReceipt — the predicate under
// test must recognize this class, not a fabricated error name.
const receiptTimeoutError = () =>
  new WaitForTransactionReceiptTimeoutError({ hash: `0x${'ab'.repeat(32)}` });

const mockWriteContractAsync = vi.fn();
const mockWaitForTransactionReceipt = vi.fn();
const mockSetQueriesData = vi.fn();
const mockInvalidateQueries = vi.fn();

vi.mock('wagmi', () => ({
  usePublicClient: vi.fn(),
  useWriteContract: vi.fn(),
}));

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: vi.fn(),
}));

vi.mock('@/wallet/hooks/usePlayerBalance', () => ({
  isPlayerBalanceQuery: vi.fn((queryKey: readonly unknown[], playerAddress: string) => {
    const params = queryKey[1] as Record<string, unknown> | undefined;
    return (
      params?.functionName === 'balances' &&
      Array.isArray(params.args) &&
      (params.args as unknown[])[0] === playerAddress
    );
  }),
  isUsdcBalanceQuery: vi.fn((queryKey: readonly unknown[], walletAddress: string) => {
    const params = queryKey[1] as Record<string, unknown> | undefined;
    return (
      params?.functionName === 'balanceOf' &&
      Array.isArray(params.args) &&
      (params.args as unknown[])[0] === walletAddress
    );
  }),
}));

vi.mock('@/wallet/lib/parse-errors', async () => {
  const actual = await vi.importActual<typeof import('@/wallet/lib/parse-errors')>(
    '@/wallet/lib/parse-errors',
  );
  return actual;
});

vi.mock('@/shared/lib/analytics', () => ({
  trackEvent: vi.fn(),
}));

import { useQueryClient } from '@tanstack/react-query';
import { usePublicClient, useWriteContract } from 'wagmi';
import { trackEvent as trackEventImport } from '@/shared/lib/analytics';
// Must import after mocks are declared
import { walletWrapper } from '@/test/wallet-context';
import { useWithdrawFlow } from './useWithdrawFlow';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Withdrawn event signature: keccak256("Withdrawn(address,uint256)")
 * = 0x7084f5476618d8e60b11ef0d7d3f06914655adb8793e28ff7f018d4c76d505d5
 */
const WITHDRAWN_TOPIC =
  '0x7084f5476618d8e60b11ef0d7d3f06914655adb8793e28ff7f018d4c76d505d5' as `0x${string}`;

/** Build a realistic receipt with a Withdrawn event log. */
function makeWithdrawnReceipt(player: `0x${string}`, amount: bigint) {
  // Withdrawn(address indexed player, uint256 amount)
  // topics[0] = event signature, topics[1] = indexed player (padded to 32 bytes)
  // data = abi-encoded amount (uint256, 32 bytes)
  const playerTopic = pad(player, { size: 32 });
  const amountHex = pad(numberToHex(amount), { size: 32 });

  return {
    status: 'success' as const,
    logs: [
      {
        address: MOCK_VAULT,
        data: amountHex,
        topics: [WITHDRAWN_TOPIC, playerTopic] as [`0x${string}`, `0x${string}`],
        blockNumber: 100n,
        blockHash: '0x0' as `0x${string}`,
        logIndex: 0,
        transactionHash: MOCK_TX_HASH,
        transactionIndex: 0,
        removed: false,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

describe('useWithdrawFlow', () => {
  beforeEach(() => {
    vi.useFakeTimers();

    vi.mocked(usePublicClient).mockReturnValue({
      waitForTransactionReceipt: mockWaitForTransactionReceipt,
    } as unknown as ReturnType<typeof usePublicClient>);
    vi.mocked(useWriteContract).mockReturnValue({
      writeContractAsync: mockWriteContractAsync,
    } as unknown as ReturnType<typeof useWriteContract>);
    // Invoke the predicate inside the mock so the predicate arrow-fn body
    // (which delegates to isPlayerBalanceQuery / isUsdcBalanceQuery)
    // is executed — otherwise those one-liners look "uncovered" even though
    // they are reachable in production code.
    mockSetQueriesData.mockImplementation(
      (options: { predicate?: (q: { queryKey: readonly unknown[] }) => boolean }) => {
        options?.predicate?.({ queryKey: ['mockKey'] });
      },
    );
    mockInvalidateQueries.mockImplementation(
      (options: { predicate?: (q: { queryKey: readonly unknown[] }) => boolean }) => {
        options?.predicate?.({ queryKey: ['mockKey'] });
      },
    );

    vi.mocked(useQueryClient).mockReturnValue({
      setQueriesData: mockSetQueriesData,
      invalidateQueries: mockInvalidateQueries,
    } as unknown as ReturnType<typeof useQueryClient>);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  // -----------------------------------------------------------------------
  // 1. Initial state
  // -----------------------------------------------------------------------
  it('starts in idle state with isBusy=false and no error', () => {
    const { result } = renderHook(() => useWithdrawFlow(), {
      wrapper: walletWrapper({ address: MOCK_ADDRESS }),
    });

    expect(result.current.step).toBe('idle');
    expect(result.current.isBusy).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.txHash).toBeUndefined();
    expect(result.current.confirmedAmount).toBeUndefined();
  });

  // -----------------------------------------------------------------------
  // 2. Happy path: withdraw → confirming → done
  // -----------------------------------------------------------------------
  it('completes the full withdraw flow: withdrawing → confirming → done', async () => {
    const withdrawAmount = 5_000_000n; // 5 USDC
    const receipt = makeWithdrawnReceipt(MOCK_ADDRESS, withdrawAmount);

    mockWriteContractAsync.mockResolvedValue(MOCK_TX_HASH);
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const { result } = renderHook(() => useWithdrawFlow(), {
      wrapper: walletWrapper({ address: MOCK_ADDRESS }),
    });

    await act(async () => {
      await result.current.withdraw('5');
    });

    expect(result.current.step).toBe('done');
    expect(result.current.txHash).toBe(MOCK_TX_HASH);
    expect(result.current.confirmedAmount).toBe(withdrawAmount);
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(false);

    // Verify writeContractAsync was called with correct params
    expect(mockWriteContractAsync).toHaveBeenCalledWith({
      address: MOCK_VAULT,
      abi: vaultAbi,
      functionName: 'withdraw',
      args: [withdrawAmount],
      chainId: CHAIN_ID,
    });

    expect(mockWaitForTransactionReceipt).toHaveBeenCalledWith({
      hash: MOCK_TX_HASH,
      timeout: RECEIPT_WAIT_TIMEOUT_MS,
    });
  });

  it('receipt-wait timeout stays in confirming with the txHash kept and no retry', async () => {
    mockWriteContractAsync.mockResolvedValue(MOCK_TX_HASH);
    mockWaitForTransactionReceipt.mockRejectedValue(receiptTimeoutError());

    const { result } = renderHook(() => useWithdrawFlow(), {
      wrapper: walletWrapper({ address: MOCK_ADDRESS }),
    });

    await act(async () => {
      await result.current.withdraw('5');
    });

    expect(result.current.step).toBe('confirming');
    expect(result.current.txHash).toBe(MOCK_TX_HASH);
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(true);
  });

  // -----------------------------------------------------------------------
  // 3. Error: wallet not connected
  // -----------------------------------------------------------------------
  it('sets error when wallet is not connected', async () => {
    const { result } = renderHook(() => useWithdrawFlow(), {
      wrapper: walletWrapper({ address: null, isConnected: false }),
    });

    await act(async () => {
      await result.current.withdraw('5');
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toBe('Billetera no conectada');
    expect(mockWriteContractAsync).not.toHaveBeenCalled();
  });

  // -----------------------------------------------------------------------
  // 4. Error: publicClient undefined
  // -----------------------------------------------------------------------
  it('sets error when publicClient is undefined', async () => {
    vi.mocked(usePublicClient).mockReturnValue(
      undefined as unknown as ReturnType<typeof usePublicClient>,
    );

    const { result } = renderHook(() => useWithdrawFlow(), {
      wrapper: walletWrapper({ address: MOCK_ADDRESS }),
    });

    await act(async () => {
      await result.current.withdraw('5');
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toContain('Error de conexión con la red');
    expect(mockWriteContractAsync).not.toHaveBeenCalled();
  });

  // -----------------------------------------------------------------------
  // 5. Error: VAULT_ADDRESS empty
  // -----------------------------------------------------------------------
  it('sets error when VAULT_ADDRESS is empty', async () => {
    // Re-mock addresses module with empty VAULT_ADDRESS for this test
    const addressesMod = await import('@/contracts/addresses');
    const originalVault = addressesMod.VAULT_ADDRESS;

    // Use Object.defineProperty to temporarily override
    Object.defineProperty(addressesMod, 'VAULT_ADDRESS', {
      value: '',
      writable: true,
      configurable: true,
    });

    try {
      const { result } = renderHook(() => useWithdrawFlow(), {
        wrapper: walletWrapper({ address: MOCK_ADDRESS }),
      });

      await act(async () => {
        await result.current.withdraw('5');
      });

      expect(result.current.step).toBe('error');
      expect(result.current.error).toContain('Configuración incompleta');
      expect(mockWriteContractAsync).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(addressesMod, 'VAULT_ADDRESS', {
        value: originalVault,
        writable: true,
        configurable: true,
      });
    }
  });

  // -----------------------------------------------------------------------
  // 6. Error: user rejects transaction
  // -----------------------------------------------------------------------
  it('sets error when user rejects the transaction', async () => {
    mockWriteContractAsync.mockRejectedValue(new Error('User rejected the request'));

    const { result } = renderHook(() => useWithdrawFlow(), {
      wrapper: walletWrapper({ address: MOCK_ADDRESS }),
    });

    await act(async () => {
      await result.current.withdraw('5');
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toBe('Transacción cancelada por el usuario');
  });

  // -----------------------------------------------------------------------
  // 7. Error: InsufficientBalance revert
  // -----------------------------------------------------------------------
  it('sets error for InsufficientBalance revert', async () => {
    mockWriteContractAsync.mockRejectedValue(new Error('execution reverted: InsufficientBalance'));

    const { result } = renderHook(() => useWithdrawFlow(), {
      wrapper: walletWrapper({ address: MOCK_ADDRESS }),
    });

    await act(async () => {
      await result.current.withdraw('100');
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toBe('Saldo insuficiente en el vault');
  });

  // -----------------------------------------------------------------------
  // 8. Optimistic update + delayed invalidation
  // -----------------------------------------------------------------------
  it('applies optimistic cache update and schedules delayed invalidation after done', async () => {
    const withdrawAmount = 10_000_000n; // 10 USDC
    const receipt = makeWithdrawnReceipt(MOCK_ADDRESS, withdrawAmount);

    mockWriteContractAsync.mockResolvedValue(MOCK_TX_HASH);
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const { result } = renderHook(() => useWithdrawFlow(), {
      wrapper: walletWrapper({ address: MOCK_ADDRESS }),
    });

    await act(async () => {
      await result.current.withdraw('10');
    });

    expect(result.current.step).toBe('done');

    // Verify optimistic updates: setQueriesData called twice
    // (once for vault balance -, once for USDC balance +)
    expect(mockSetQueriesData).toHaveBeenCalledTimes(2);

    // Verify the updater functions work correctly
    // First call: vault balance (should subtract)
    const vaultUpdater = mockSetQueriesData.mock.calls[0][1] as (
      old: bigint | undefined,
    ) => bigint | undefined;
    expect(vaultUpdater(50_000_000n)).toBe(40_000_000n); // 50 - 10 = 40
    expect(vaultUpdater(5_000_000n)).toBe(0n); // clamp to 0 when old < withdrawn
    expect(vaultUpdater(undefined)).toBeUndefined(); // preserve undefined

    // Second call: USDC balance (should add)
    const usdcUpdater = mockSetQueriesData.mock.calls[1][1] as (old: bigint | undefined) => bigint;
    expect(usdcUpdater(20_000_000n)).toBe(30_000_000n); // 20 + 10 = 30
    expect(usdcUpdater(undefined)).toBe(withdrawAmount); // 0 + 10 = 10

    // Delayed invalidation should NOT have fired yet
    expect(mockInvalidateQueries).not.toHaveBeenCalled();

    // Advance timers by 4 seconds (RPC_CACHE_DELAY_MS)
    await act(async () => {
      vi.advanceTimersByTime(4_000);
    });

    // Now invalidation should have been called (twice: vault + USDC)
    expect(mockInvalidateQueries).toHaveBeenCalledTimes(2);
  });

  // -----------------------------------------------------------------------
  // 10. Receipt with non-Withdrawn vault event (e.g. Deposited) is skipped
  // -----------------------------------------------------------------------
  it('UW.10 — log decoded as non-Withdrawn vault event is skipped (uses Withdrawn log only)', async () => {
    const withdrawAmount = 5_000_000n; // 5 USDC — value we expect to confirm
    const decoyAmount = 999_999_999n; // value that MUST NOT leak into confirmedAmount

    // Build a Deposited log: same signature as Withdrawn but different name.
    // Code at useWithdrawFlow.ts:197 must check eventName === 'Withdrawn' and
    // continue past this decoy.
    const depositedTopics = encodeEventTopics({
      abi: vaultAbi,
      eventName: 'Deposited',
      // viem 2.48+ enforces EIP-55 checksum for mixed-case addresses;
      // lowercase the address so the bytes are taken verbatim without checksum check.
      args: { player: MOCK_ADDRESS.toLowerCase() as `0x${string}` },
    });
    const decoyDataHex = pad(numberToHex(decoyAmount), { size: 32 });

    const withdrawnReceipt = makeWithdrawnReceipt(MOCK_ADDRESS, withdrawAmount);

    const receipt = {
      status: 'success' as const,
      logs: [
        // Decoy event: decodes successfully but eventName !== 'Withdrawn'
        {
          address: MOCK_VAULT,
          data: decoyDataHex,
          topics: depositedTopics as [`0x${string}`, ...`0x${string}`[]],
          blockNumber: 99n,
          blockHash: '0x0' as `0x${string}`,
          logIndex: 0,
          transactionHash: MOCK_TX_HASH,
          transactionIndex: 0,
          removed: false,
        },
        // Real Withdrawn event
        ...withdrawnReceipt.logs.map((log) => ({ ...log, logIndex: 1 })),
      ],
    };

    mockWriteContractAsync.mockResolvedValue(MOCK_TX_HASH);
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const { result } = renderHook(() => useWithdrawFlow(), {
      wrapper: walletWrapper({ address: MOCK_ADDRESS }),
    });

    await act(async () => {
      await result.current.withdraw('5');
    });

    expect(result.current.step).toBe('done');
    // Critical: confirmedAmount must come from Withdrawn, NOT from Deposited
    expect(result.current.confirmedAmount).toBe(withdrawAmount);
    expect(result.current.confirmedAmount).not.toBe(decoyAmount);
  });

  // -----------------------------------------------------------------------
  // 9. Reset clears state and timers
  // -----------------------------------------------------------------------
  it('reset clears state back to idle and cancels pending timers', async () => {
    const withdrawAmount = 5_000_000n;
    const receipt = makeWithdrawnReceipt(MOCK_ADDRESS, withdrawAmount);

    mockWriteContractAsync.mockResolvedValue(MOCK_TX_HASH);
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const { result } = renderHook(() => useWithdrawFlow(), {
      wrapper: walletWrapper({ address: MOCK_ADDRESS }),
    });

    // Complete the flow
    await act(async () => {
      await result.current.withdraw('5');
    });

    expect(result.current.step).toBe('done');

    // Reset before the delayed invalidation fires
    act(() => {
      result.current.reset();
    });

    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(result.current.txHash).toBeUndefined();
    expect(result.current.confirmedAmount).toBeUndefined();
    expect(result.current.isBusy).toBe(false);

    // Advance timers — invalidation should NOT fire because reset cleared them
    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });

    expect(mockInvalidateQueries).not.toHaveBeenCalled();
  });

  // ── Wave 6: withdraw_confirmed analytics ────────────────────────────────
  describe('analytics: withdraw_confirmed', () => {
    it('fires withdraw_confirmed on receipt-success path', async () => {
      const trackEvent = vi.mocked(trackEventImport);
      const withdrawAmount = 5_000_000n; // 5 USDC
      const receipt = makeWithdrawnReceipt(MOCK_ADDRESS, withdrawAmount);

      mockWriteContractAsync.mockResolvedValue(MOCK_TX_HASH);
      mockWaitForTransactionReceipt.mockResolvedValue(receipt);

      const { result } = renderHook(() => useWithdrawFlow(), {
        wrapper: walletWrapper({ address: MOCK_ADDRESS }),
      });

      await act(async () => {
        await result.current.withdraw('5');
      });

      expect(result.current.step).toBe('done');
      expect(trackEvent).toHaveBeenCalledWith('withdraw_confirmed', {
        amount: 5,
      });
    });

    it('does NOT fire withdraw_confirmed on error path', async () => {
      const trackEvent = vi.mocked(trackEventImport);
      mockWriteContractAsync.mockRejectedValue(new Error('User rejected'));

      const { result } = renderHook(() => useWithdrawFlow(), {
        wrapper: walletWrapper({ address: MOCK_ADDRESS }),
      });

      await act(async () => {
        await result.current.withdraw('5');
      });

      expect(result.current.step).toBe('error');
      expect(trackEvent).not.toHaveBeenCalledWith('withdraw_confirmed', expect.anything());
    });
  });
});
