import { act, renderHook } from '@testing-library/react';
import { parseUnits, TimeoutError, WaitForTransactionReceiptTimeoutError } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks — vi.mock calls are hoisted before imports
// ---------------------------------------------------------------------------

// viem's REAL rejection from waitForTransactionReceipt — the predicate under
// test must recognize this class, not a fabricated error name.
const receiptTimeoutError = () =>
  new WaitForTransactionReceiptTimeoutError({ hash: `0x${'ab'.repeat(32)}` });

/** Transport RPC stall (viem TimeoutError) — same unverified outcome (JD r2). */
const transportTimeoutError = () => new TimeoutError({ body: {}, url: 'https://rpc' });

const mockWriteApprove = vi.fn();
const mockWriteDeposit = vi.fn();
const mockRefetchAllowance = vi.fn();

/** Shared render boilerplate: every test mounts the hook with the harness wallet. */
function renderFlow() {
  return renderHook(() => useDepositFlow(), { wrapper: walletWrapper({ address: ADDRESS }) });
}

vi.mock('wagmi', () => ({
  usePublicClient: vi.fn(),
  useWriteContract: vi.fn(),
  useReadContract: vi.fn(),
}));

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: vi.fn(),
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

vi.mock('@/wallet/lib/error-logger', () => ({
  useErrorLogger: vi.fn(),
}));

vi.mock('@/shared/lib/analytics', () => ({
  trackEvent: vi.fn(),
}));

import { useQueryClient } from '@tanstack/react-query';
import { usePublicClient, useReadContract, useWriteContract } from 'wagmi';
import { USDC_ADDRESS, VAULT_ADDRESS } from '@/contracts/addresses';
import { trackEvent as trackEventImport } from '@/shared/lib/analytics';
// Import mocked modules to configure per-test
import { walletWrapper } from '@/test/wallet-context';
import { useDepositFlow } from '@/wallet/hooks/useDepositFlow';
import {
  ADDRESS,
  APPROVE_TX,
  createDepositReceipt,
  createMockPublicClient,
  createMockQueryClient,
  DEPOSIT_TX,
} from './useDepositFlow-test-helpers.js';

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
  // address is now sourced from WalletContext.Provider, not from wagmi useAccount.
  const hasPublicClientOverride = overrides !== undefined && 'publicClient' in overrides;
  const publicClient = hasPublicClientOverride ? overrides?.publicClient : createMockPublicClient();
  const queryClient = overrides?.queryClient ?? createMockQueryClient();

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
    const { result } = renderFlow();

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

    (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ status: 'success', logs: [] })
      .mockResolvedValueOnce(receipt);

    const { result } = renderFlow();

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

  it.each(['timer', 'transport stall'])(
    'deposit receipt %s timeout: stays in deposit-confirming, hash kept',
    async (kind: string) => {
      const { publicClient } = setupDefaultMocks();
      mockWriteApprove.mockResolvedValue(APPROVE_TX);
      mockWriteDeposit.mockResolvedValue(DEPOSIT_TX);
      (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({ status: 'success', logs: [] })
        .mockRejectedValueOnce(kind === 'timer' ? receiptTimeoutError() : transportTimeoutError()); // deposit receipt

      const { result } = renderFlow();

      await act(async () => {
        await result.current.deposit('5');
      });

      expect(result.current.step).toBe('deposit-confirming');
      expect(result.current.depositTxHash).toBe(DEPOSIT_TX);
      expect(result.current.error).toBeNull();
      expect(result.current.isBusy).toBe(true);
    },
  );

  it('approve receipt timeout: stays in approve-confirming, hash kept', async () => {
    const { publicClient } = setupDefaultMocks();
    mockWriteApprove.mockResolvedValue(APPROVE_TX);
    (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      receiptTimeoutError(),
    );

    const { result } = renderFlow();

    await act(async () => {
      await result.current.deposit('5');
    });

    expect(result.current.step).toBe('approve-confirming');
    expect(result.current.approveTxHash).toBe(APPROVE_TX);
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(true);
    expect(mockWriteDeposit).not.toHaveBeenCalled();
  });

  it('skips approve when allowance >= amount', async () => {
    const { publicClient } = setupDefaultMocks({ currentAllowance: 10_000_000n });
    const amount = parseUnits('5', 6);
    const receipt = createDepositReceipt(ADDRESS, amount);

    // refetchAllowance returns sufficient allowance
    mockRefetchAllowance.mockResolvedValue({ data: 10_000_000n });

    mockWriteApprove.mockResolvedValue(APPROVE_TX);
    mockWriteDeposit.mockResolvedValue(DEPOSIT_TX);
    // 2 receipts: deposit → approve(0) revoke
    (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(receipt) // deposit
      .mockResolvedValueOnce({ status: 'success', logs: [] }); // approve(0) revoke

    const { result } = renderFlow();

    await act(async () => {
      await result.current.deposit('5');
    });

    expect(result.current.step).toBe('done');
    expect(mockWriteDeposit).toHaveBeenCalledOnce();
    expect(result.current.approveTxHash).toBeUndefined();
    // approve(0) revocation is called after deposit success
    expect(mockWriteApprove).toHaveBeenCalledOnce();
    expect(result.current.depositTxHash).toBe(DEPOSIT_TX);
  });

  it('error: wallet not connected', async () => {
    setupDefaultMocks();

    const { result } = renderHook(() => useDepositFlow(), {
      wrapper: walletWrapper({ address: null }),
    });

    await act(async () => {
      await result.current.deposit('10');
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toBe('Billetera no conectada');
  });

  it('error: publicClient undefined', async () => {
    setupDefaultMocks({ publicClient: undefined });

    const { result } = renderFlow();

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
      const { result } = renderFlow();

      await act(async () => {
        await result.current.deposit('10');
      });

      expect(result.current.step).toBe('error');
      expect(result.current.error).toBe(
        'Configuración incompleta: dirección del USDC no configurada',
      );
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
      const { result } = renderFlow();

      await act(async () => {
        await result.current.deposit('10');
      });

      expect(result.current.step).toBe('error');
      expect(result.current.error).toBe(
        'Configuración incompleta: dirección del Vault no configurada',
      );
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

    const { result } = renderFlow();

    await act(async () => {
      await result.current.deposit('10'); // Requesting 10 USDC but only have 1
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toBe('Saldo USDC insuficiente');
  });

  it('error: user rejects approve tx', async () => {
    setupDefaultMocks();

    mockWriteApprove.mockRejectedValue(new Error('User rejected the request'));

    const { result } = renderFlow();

    await act(async () => {
      await result.current.deposit('5');
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toBe('Transacción cancelada por el usuario');
  });

  it('error: user rejects deposit tx', async () => {
    const { publicClient } = setupDefaultMocks();

    mockWriteApprove.mockResolvedValue(APPROVE_TX);
    (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      status: 'success',
      logs: [],
    });

    mockWriteDeposit.mockRejectedValue(new Error('User rejected the request'));

    const { result } = renderFlow();

    await act(async () => {
      await result.current.deposit('5');
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toBe('Transacción cancelada por el usuario');
  });

  it('error: deposit reverts', async () => {
    const { publicClient } = setupDefaultMocks();

    mockWriteApprove.mockResolvedValue(APPROVE_TX);
    (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      status: 'success',
      logs: [],
    });

    mockWriteDeposit.mockRejectedValue(
      new Error('Transaction reverted: reason: InsufficientBalance'),
    );

    const { result } = renderFlow();

    await act(async () => {
      await result.current.deposit('5');
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toBe('Transacción revertida');
  });

  it('error: deposit simulation reverts before the wallet prompt', async () => {
    const { publicClient } = setupDefaultMocks();

    mockWriteApprove.mockResolvedValue(APPROVE_TX);
    (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      status: 'success',
      logs: [],
    });

    (publicClient!.simulateContract as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('Transaction reverted: reason: VaultPaused'),
    );

    const { result } = renderFlow();

    await act(async () => {
      await result.current.deposit('5');
    });

    expect(result.current.step).toBe('error');
    expect(result.current.error).toBe('Transacción revertida');
    // A failed simulation must never reach the wallet prompt.
    expect(mockWriteDeposit).not.toHaveBeenCalled();
  });

  describe('post-deposit approval revocation', () => {
    it('LLAMA approve(0) al completar el deposit', async () => {
      const { publicClient } = setupDefaultMocks();
      const amount = parseUnits('5', 6);
      const receipt = createDepositReceipt(ADDRESS, amount);

      mockWriteApprove.mockResolvedValue(APPROVE_TX);
      mockWriteDeposit.mockResolvedValue(DEPOSIT_TX);

      // 3 receipts: approve → deposit → approve(0)
      (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({ status: 'success', logs: [] }) // approve
        .mockResolvedValueOnce(receipt) // deposit
        .mockResolvedValueOnce({ status: 'success', logs: [] }); // approve(0)

      const { result } = renderFlow();

      await act(async () => {
        await result.current.deposit('5');
      });

      expect(result.current.step).toBe('done');
      expect(mockWriteApprove).toHaveBeenCalledTimes(2);
      // Second call: approve(0)
      expect(mockWriteApprove.mock.calls[1][0]).toMatchObject({
        address: USDC_ADDRESS,
        functionName: 'approve',
        args: [VAULT_ADDRESS, 0n],
      });
    });

    it('si approve(0) falla, el flujo continúa a done', async () => {
      const { publicClient } = setupDefaultMocks();
      const amount = parseUnits('5', 6);
      const receipt = createDepositReceipt(ADDRESS, amount);

      mockWriteApprove.mockResolvedValueOnce(APPROVE_TX);
      // Second call (approve(0)) rejects
      mockWriteApprove.mockRejectedValueOnce(new Error('reverted'));
      mockWriteDeposit.mockResolvedValue(DEPOSIT_TX);

      // Only 2 receipts: approve → deposit (approve(0) never gets a receipt)
      (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({ status: 'success', logs: [] }) // approve
        .mockResolvedValueOnce(receipt); // deposit

      const { result } = renderFlow();

      await act(async () => {
        await result.current.deposit('5');
      });

      // approve(0) error is swallowed — flow completes
      expect(result.current.step).toBe('done');
      expect(result.current.error).toBeNull();
    });

    it('approve(0) exitoso → no interrumpe el flujo', async () => {
      const { publicClient } = setupDefaultMocks();
      const amount = parseUnits('5', 6);
      const receipt = createDepositReceipt(ADDRESS, amount);

      mockWriteApprove.mockResolvedValue(APPROVE_TX);
      mockWriteDeposit.mockResolvedValue(DEPOSIT_TX);

      // 3 receipts: approve → deposit → approve(0)
      (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({ status: 'success', logs: [] }) // approve
        .mockResolvedValueOnce(receipt) // deposit
        .mockResolvedValueOnce({ status: 'success', logs: [] }); // approve(0)

      const { result } = renderFlow();

      await act(async () => {
        await result.current.deposit('5');
      });

      expect(result.current.step).toBe('done');
      expect(result.current.confirmedAmount).toBe(amount);
      expect(mockWriteApprove).toHaveBeenCalledTimes(2);
    });
  });

  // ── Wave 6: deposit_confirmed analytics ─────────────────────────────────
  describe('analytics: deposit_confirmed', () => {
    it('fires deposit_confirmed on receipt-success path', async () => {
      const trackEvent = vi.mocked(trackEventImport);
      const { publicClient } = setupDefaultMocks();
      const amount = parseUnits('5', 6);
      const receipt = createDepositReceipt(ADDRESS, amount);

      mockWriteApprove.mockResolvedValue(APPROVE_TX);
      mockWriteDeposit.mockResolvedValue(DEPOSIT_TX);

      (publicClient!.waitForTransactionReceipt as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({ status: 'success', logs: [] })
        .mockResolvedValueOnce(receipt); // deposit receipt

      const { result } = renderFlow();

      await act(async () => {
        await result.current.deposit('5');
      });

      expect(result.current.step).toBe('done');
      expect(trackEvent).toHaveBeenCalledWith('deposit_confirmed', {
        amount: 5,
      });
    });

    it('does NOT fire deposit_confirmed on error path', async () => {
      const trackEvent = vi.mocked(trackEventImport);
      setupDefaultMocks();

      mockWriteApprove.mockRejectedValue(new Error('User rejected'));

      const { result } = renderFlow();

      await act(async () => {
        await result.current.deposit('5');
      });

      expect(result.current.step).toBe('error');
      expect(trackEvent).not.toHaveBeenCalledWith('deposit_confirmed', expect.anything());
    });
  });
});
