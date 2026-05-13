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
// Import mocked modules to configure per-test
import { useAccount, usePublicClient, useReadContract, useWriteContract } from 'wagmi';
import { vaultAbi } from '@/contracts/vault-abi';
import { useDepositFlow } from '@/wallet/hooks/useDepositFlow';
import {
  isAllowanceQuery,
  isPlayerBalanceQuery,
  isUsdcBalanceQuery,
} from '@/wallet/hooks/usePlayerBalance';

const mockedUseAccount = vi.mocked(useAccount);
const mockedUsePublicClient = vi.mocked(usePublicClient);
const mockedUseWriteContract = vi.mocked(useWriteContract);
const mockedUseReadContract = vi.mocked(useReadContract);
const mockedUseQueryClient = vi.mocked(useQueryClient);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const ADDRESS = '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`;
const APPROVE_TX =
  '0xaaaa000000000000000000000000000000000000000000000000000000000001' as `0x${string}`;
const DEPOSIT_TX =
  '0xbbbb000000000000000000000000000000000000000000000000000000000002' as `0x${string}`;

function createMockPublicClient() {
  return {
    waitForTransactionReceipt: vi.fn(),
  };
}

function createMockQueryClient() {
  // Predicate-invoking mocks: invoke the predicate and updater so the arrow-fn bodies
  // inside useDepositFlow (scheduleDelayedInvalidation + applyOptimisticUpdate) execute.
  // This covers lines 137,140,143,156,158,163,166-167,173,175,261,263 (engram #1249, PR #340).
  const setQueriesData = vi.fn(
    (
      options: { predicate?: (q: { queryKey: readonly unknown[] }) => boolean },
      updater?: (old: bigint | undefined) => bigint | undefined,
    ) => {
      options?.predicate?.({ queryKey: ['mockKey'] });
      if (typeof updater === 'function') {
        // Exercise both branches of the USDC balance updater:
        // - old === undefined (early return)
        // - old > depositedAmount (subtract)
        // - old <= depositedAmount (clamp to 0n)
        updater(undefined);
        updater(0n);
        updater(1_000_000n);
        updater(1_000_000_000n);
      }
    },
  );
  const invalidateQueries = vi.fn(
    (options: { predicate?: (q: { queryKey: readonly unknown[] }) => boolean }) => {
      options?.predicate?.({ queryKey: ['mockKey'] });
    },
  );
  return { setQueriesData, invalidateQueries };
}

/** Build a realistic deposit receipt with an encoded Deposited event log. */
function createDepositReceipt(player: `0x${string}`, amount: bigint) {
  const depositedEventAbi = [
    {
      anonymous: false,
      inputs: [
        { indexed: true, internalType: 'address', name: 'player', type: 'address' },
        { indexed: false, internalType: 'uint256', name: 'amount', type: 'uint256' },
      ],
      name: 'Deposited',
      type: 'event',
    },
  ] as const;

  const topics = encodeEventTopics({
    abi: depositedEventAbi,
    eventName: 'Deposited',
    args: { player },
  });

  const data = encodeAbiParameters([{ type: 'uint256' }], [amount]);

  return {
    status: 'success' as const,
    logs: [
      {
        address: '0x1234567890123456789012345678901234567890' as `0x${string}`,
        topics,
        data,
        blockHash:
          '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
        blockNumber: 100n,
        transactionHash: DEPOSIT_TX,
        transactionIndex: 0,
        logIndex: 0,
        removed: false,
      },
    ],
  };
}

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

describe('useDepositFlow', () => {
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

  it('starts in idle state', () => {
    setupDefaultMocks();
    const { result } = renderHook(() => useDepositFlow());

    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(false);
    expect(result.current.approveTxHash).toBeUndefined();
    expect(result.current.depositTxHash).toBeUndefined();
    expect(result.current.confirmedAmount).toBeUndefined();
  });

  it('happy path: approve + deposit → done', async () => {
    const { publicClient } = setupDefaultMocks();
    const amount = parseUnits('5', 6); // 5_000_000n
    const receipt = createDepositReceipt(ADDRESS, amount);

    mockWriteApprove.mockResolvedValue(APPROVE_TX);
    mockWriteDeposit.mockResolvedValue(DEPOSIT_TX);

    // biome-ignore lint/style/noNonNullAssertion: test assertion — publicClient existence verified by test setup
    (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ status: 'success', logs: [] }) // approve receipt
      .mockResolvedValueOnce(receipt); // deposit receipt

    const { result } = renderHook(() => useDepositFlow());

    await act(async () => {
      await result.current.deposit('5');
    });

    expect(result.current.step).toBe('done');
    expect(result.current.error).toBeNull();
    expect(result.current.approveTxHash).toBe(APPROVE_TX);
    expect(result.current.depositTxHash).toBe(DEPOSIT_TX);
    expect(result.current.confirmedAmount).toBe(amount);
    expect(result.current.isBusy).toBe(false);
  });

  it('skips approve when allowance >= amount', async () => {
    const { publicClient } = setupDefaultMocks({ currentAllowance: 10_000_000n });
    const amount = parseUnits('5', 6);
    const receipt = createDepositReceipt(ADDRESS, amount);

    // refetchAllowance returns sufficient allowance
    mockRefetchAllowance.mockResolvedValue({ data: 10_000_000n });

    mockWriteDeposit.mockResolvedValue(DEPOSIT_TX);
    // biome-ignore lint/style/noNonNullAssertion: test assertion — publicClient existence verified by test setup
    (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      receipt,
    );

    const { result } = renderHook(() => useDepositFlow());

    await act(async () => {
      await result.current.deposit('5');
    });

    expect(result.current.step).toBe('done');
    expect(mockWriteApprove).not.toHaveBeenCalled();
    expect(mockWriteDeposit).toHaveBeenCalledOnce();
    expect(result.current.approveTxHash).toBeUndefined();
    expect(result.current.depositTxHash).toBe(DEPOSIT_TX);
  });

  it('error: wallet not connected', async () => {
    setupDefaultMocks({ address: undefined });

    const { result } = renderHook(() => useDepositFlow());

    await act(async () => {
      await result.current.deposit('10');
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toBe('Wallet no conectada');
  });

  it('error: publicClient undefined', async () => {
    setupDefaultMocks({ publicClient: undefined });

    const { result } = renderHook(() => useDepositFlow());

    await act(async () => {
      await result.current.deposit('10');
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toBe(
      'Error de conexión con la red. Recarga la página e intenta de nuevo.',
    );
  });

  it('error: USDC_ADDRESS empty', async () => {
    setupDefaultMocks();

    const addressesMock = await import('@/contracts/addresses');
    const origUsdc = addressesMock.USDC_ADDRESS;
    Object.defineProperty(addressesMock, 'USDC_ADDRESS', {
      value: '' as `0x${string}`,
      writable: true,
      configurable: true,
    });

    try {
      const { result } = renderHook(() => useDepositFlow());

      await act(async () => {
        await result.current.deposit('10');
      });

      expect(result.current.step).toBe('error');
      expect(result.current.error).toBe('Configuración incompleta: dirección USDC no configurada');
    } finally {
      Object.defineProperty(addressesMock, 'USDC_ADDRESS', {
        value: origUsdc,
        writable: true,
        configurable: true,
      });
    }
  });

  it('error: VAULT_ADDRESS empty', async () => {
    setupDefaultMocks();

    // Temporarily override VAULT_ADDRESS
    const addressesMock = await import('@/contracts/addresses');
    const origVault = addressesMock.VAULT_ADDRESS;
    Object.defineProperty(addressesMock, 'VAULT_ADDRESS', {
      value: '' as `0x${string}`,
      writable: true,
      configurable: true,
    });

    try {
      const { result } = renderHook(() => useDepositFlow());

      await act(async () => {
        await result.current.deposit('10');
      });

      expect(result.current.step).toBe('error');
      expect(result.current.error).toBe('Configuración incompleta: dirección Vault no configurada');
    } finally {
      Object.defineProperty(addressesMock, 'VAULT_ADDRESS', {
        value: origVault,
        writable: true,
        configurable: true,
      });
    }
  });

  it('error: insufficient USDC balance (pre-flight)', async () => {
    setupDefaultMocks({ usdcBalance: 1_000_000n }); // 1 USDC

    const { result } = renderHook(() => useDepositFlow());

    await act(async () => {
      await result.current.deposit('10'); // Requesting 10 USDC but only have 1
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toBe('Saldo USDC insuficiente');
  });

  it('error: user rejects approve tx', async () => {
    setupDefaultMocks();

    mockWriteApprove.mockRejectedValue(new Error('User rejected the request'));

    const { result } = renderHook(() => useDepositFlow());

    await act(async () => {
      await result.current.deposit('5');
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toBe('Transacción cancelada por el usuario');
  });

  it('error: user rejects deposit tx', async () => {
    const { publicClient } = setupDefaultMocks();

    mockWriteApprove.mockResolvedValue(APPROVE_TX);
    // biome-ignore lint/style/noNonNullAssertion: test assertion — publicClient existence verified by test setup
    (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      status: 'success',
      logs: [],
    });

    mockWriteDeposit.mockRejectedValue(new Error('User rejected the request'));

    const { result } = renderHook(() => useDepositFlow());

    await act(async () => {
      await result.current.deposit('5');
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toBe('Transacción cancelada por el usuario');
  });

  it('error: deposit reverts', async () => {
    const { publicClient } = setupDefaultMocks();

    mockWriteApprove.mockResolvedValue(APPROVE_TX);
    // biome-ignore lint/style/noNonNullAssertion: test assertion — publicClient existence verified by test setup
    (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      status: 'success',
      logs: [],
    });

    mockWriteDeposit.mockRejectedValue(
      new Error('Transaction reverted: reason: InsufficientBalance'),
    );

    const { result } = renderHook(() => useDepositFlow());

    await act(async () => {
      await result.current.deposit('5');
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toBe('Transacción revertida');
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
