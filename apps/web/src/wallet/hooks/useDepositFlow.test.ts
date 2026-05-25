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
// Import mocked modules to configure per-test
import { useAccount, usePublicClient, useReadContract, useWriteContract } from 'wagmi';
import { useDepositFlow } from '@/wallet/hooks/useDepositFlow';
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
});
