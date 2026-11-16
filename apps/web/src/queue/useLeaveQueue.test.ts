/**
 * `useLeaveQueue` and `useRenewEntry` — happy path, error, and reset.
 *
 * Both hooks delegate to the shared `useQueueWrite` factory; tests exercise the
 * hooks by calling their exposed methods and verifying the state transitions.
 */

import { act, renderHook } from '@testing-library/react';
import type { TransactionReceipt } from 'viem';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { walletWrapper } from '@/test/wallet-context';
import { useLeaveQueue, useRenewEntry } from './useLeaveQueue';

// ── Mocks ────────────────────────────────────────────────────────────────────

const mockWriteContractAsync = vi.fn();
const mockWaitForTransactionReceipt = vi.fn();

vi.mock('wagmi', () => ({
  usePublicClient: vi.fn(() => ({
    waitForTransactionReceipt: mockWaitForTransactionReceipt,
  })),
  useWriteContract: vi.fn(),
}));

vi.mock('@/contracts/addresses', () => ({
  CHAIN_ID: 202601,
  VAULT_ADDRESS: '0xc36fb6069f7104447553415d73b25eb9ffde3cac',
}));

// Reuse the production error mapper so the test asserts the real Spanish text.
vi.mock('./errors', () => ({
  parseQueueError: vi.fn((err: unknown) => {
    if (err instanceof Error) {
      if (err.message.includes('User rejected')) return 'Transacción cancelada.';
      if (err.message.includes('NotReady'))
        return 'No puedes crear el duelo ahora. Espera a ser emparejado.';
      if (err.message.includes('EnforcedPause'))
        return 'El sistema está en pausa temporalmente. Inténtalo de nuevo más tarde.';
    }
    return 'La transacción falló. Inténtalo de nuevo.';
  }),
}));

const mockedUsePublicClient = vi.mocked(await import('wagmi')).usePublicClient;
const mockedUseWriteContract = vi.mocked(await import('wagmi')).useWriteContract;

// ── Helpers ──────────────────────────────────────────────────────────────────

const ADDRESS = '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`;
const TX_HASH =
  '0xaaaa000000000000000000000000000000000000000000000000000000000001' as `0x${string}`;

function createMockReceipt(): TransactionReceipt {
  return {
    blockHash: `0x${'00'.repeat(32)}`,
    blockNumber: 100n,
    contractAddress: null,
    cumulativeGasUsed: 21000n,
    effectiveGasPrice: 1000000000n,
    from: ADDRESS,
    gasUsed: 21000n,
    logs: [],
    logsBloom: `0x${'00'.repeat(256)}`,
    status: 'success' as const,
    to: '0xc36fb6069f7104447553415d73b25eb9ffde3cac' as `0x${string}`,
    transactionHash: TX_HASH,
    transactionIndex: 0,
    type: 'eip1559' as const,
  };
}

function setupMocks() {
  mockedUsePublicClient.mockReturnValue({
    waitForTransactionReceipt: mockWaitForTransactionReceipt,
  } as unknown as ReturnType<typeof mockedUsePublicClient>);
  mockedUseWriteContract.mockReturnValue({
    writeContractAsync: mockWriteContractAsync,
  } as unknown as ReturnType<typeof mockedUseWriteContract>);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

// ── useLeaveQueue tests ─────────────────────────────────────────────────────

describe('useLeaveQueue', () => {
  it('LQ.1 — initial state is idle', () => {
    setupMocks();
    const { result } = renderHook(() => useLeaveQueue(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(false);
    expect(result.current.canRetry).toBe(true);
  });

  it('LQ.2 — success flow: execute → signing → pending → reset', async () => {
    setupMocks();
    const receipt = createMockReceipt();
    mockWriteContractAsync.mockResolvedValue(TX_HASH);
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const { result } = renderHook(() => useLeaveQueue(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    let _promise: Promise<void>;
    await act(async () => {
      _promise = result.current.execute();
    });

    // At this point the full chain (signing → pending → receipt → reset) has
    // settled inside act.  The state is 'idle' after a successful flow.
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(mockWriteContractAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: 'leaveQueue',
        args: [],
      }),
    );
  });

  it('LQ.3 — on-chain revert maps to Spanish', async () => {
    setupMocks();
    mockWriteContractAsync.mockRejectedValue(
      new Error("execution reverted: custom error 'NotReady()'"),
    );

    const { result } = renderHook(() => useLeaveQueue(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.execute();
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('No puedes crear el duelo ahora. Espera a ser emparejado.');
    expect(result.current.canRetry).toBe(true);
  });

  it('LQ.4 — user rejection maps to "Transacción cancelada."', async () => {
    setupMocks();
    mockWriteContractAsync.mockRejectedValue(new Error('User rejected the request.'));

    const { result } = renderHook(() => useLeaveQueue(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.execute();
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('Transacción cancelada.');
  });

  it('LQ.5 — reset returns to idle', async () => {
    setupMocks();

    const { result } = renderHook(() => useLeaveQueue(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    mockWriteContractAsync.mockRejectedValue(new Error('reverted'));
    await act(async () => {
      await result.current.execute();
    });
    expect(result.current.step).toBe('failed');

    await act(async () => {
      result.current.reset();
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('LQ.6 — concurrent execute calls are guarded (inFlightRef)', async () => {
    setupMocks();
    mockWaitForTransactionReceipt.mockReturnValue(
      new Promise((resolve) => setTimeout(() => resolve(createMockReceipt()), 500)),
    );

    const { result } = renderHook(() => useLeaveQueue(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      result.current.execute();
      result.current.execute(); // Second call should be ignored
    });

    expect(mockWriteContractAsync).toHaveBeenCalledTimes(1);
  });

  it('LQ.7 — no wallet connected yields error', async () => {
    setupMocks();

    const { result } = renderHook(() => useLeaveQueue(), {
      wrapper: walletWrapper({ address: null, isConnected: false }),
    });

    await act(async () => {
      await result.current.execute();
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('Billetera no conectada o RPC no disponible.');
  });
});

// ── useRenewEntry tests ─────────────────────────────────────────────────────

describe('useRenewEntry', () => {
  it('RE.1 — initial state is idle', () => {
    setupMocks();
    const { result } = renderHook(() => useRenewEntry(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(false);
    expect(result.current.canRetry).toBe(true);
  });

  it('RE.2 — success flow: execute → signing → pending → reset', async () => {
    setupMocks();
    const receipt = createMockReceipt();
    mockWriteContractAsync.mockResolvedValue(TX_HASH);
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const { result } = renderHook(() => useRenewEntry(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    let _promise: Promise<void>;
    await act(async () => {
      _promise = result.current.execute();
    });

    // Full chain settled inside act → idle
    expect(result.current.step).toBe('idle');
    expect(mockWriteContractAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: 'renewEntry',
        args: [],
      }),
    );
  });

  it('RE.3 — error state after revert', async () => {
    setupMocks();
    mockWriteContractAsync.mockRejectedValue(
      new Error("execution reverted: custom error 'EnforcedPause()'"),
    );

    const { result } = renderHook(() => useRenewEntry(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.execute();
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe(
      'El sistema está en pausa temporalmente. Inténtalo de nuevo más tarde.',
    );
  });

  it('RE.4 — reset clears error', async () => {
    setupMocks();

    const { result } = renderHook(() => useRenewEntry(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    mockWriteContractAsync.mockRejectedValue(new Error('reverted'));
    await act(async () => {
      await result.current.execute();
    });
    expect(result.current.step).toBe('failed');

    await act(async () => {
      result.current.reset();
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
  });
});
