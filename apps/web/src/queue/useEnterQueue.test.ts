/**
 * useEnterQueue — happy path + AlreadyQueued error.

 * Uses the same mock-based pattern as useCreateDuelIntent.test.ts.
 */

import { act, renderHook } from '@testing-library/react';
import type { TransactionReceipt } from 'viem';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { walletWrapper } from '@/test/wallet-context';
import { useEnterQueue } from './useEnterQueue';

// ── Mocks ──────────────────────────────────────────────────────────────────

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

vi.mock('./errors', () => ({
  parseQueueError: vi.fn((err: unknown) => {
    if (err instanceof Error) {
      if (err.message.includes('User rejected')) return 'Transacción cancelada.';
      if (err.message.includes('AlreadyQueued'))
        return 'Ya estás en la cola. Espera a ser emparejado o renueva tu entrada.';
      if (err.message.includes('InsufficientBalance'))
        return 'No tienes saldo suficiente. Deposita USDC primero.';
      if (err.message.includes('PlayerInDuel')) return 'Ya tienes un duelo activo.';
      if (err.message.includes('TierNotActive')) return 'Este nivel está desactivado ahora mismo.';
      if (err.message.includes('EnforcedPause'))
        return 'El sistema está en pausa temporalmente. Inténtalo de nuevo más tarde.';
    }
    return 'La transacción falló. Inténtalo de nuevo.';
  }),
}));

const mockedUsePublicClient = vi.mocked(await import('wagmi')).usePublicClient;
const mockedUseWriteContract = vi.mocked(await import('wagmi')).useWriteContract;

// ── Helpers ────────────────────────────────────────────────────────────────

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

// ── Tests ──────────────────────────────────────────────────────────────────

describe('useEnterQueue', () => {
  it('UE.1 — initial state is idle', () => {
    setupMocks();
    const { result } = renderHook(() => useEnterQueue(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(false);
    expect(result.current.canRetry).toBe(true);
  });

  it('UE.2 — success path: enters queue, flow completes', async () => {
    setupMocks();
    const receipt = createMockReceipt();
    mockWriteContractAsync.mockResolvedValue(TX_HASH);
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const { result } = renderHook(() => useEnterQueue(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.enter(0, 1);
    });

    expect(mockWriteContractAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: 'enterQueue',
        args: [0, 1],
      }),
    );
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('UE.3 — AlreadyQueued error is mapped to Spanish', async () => {
    setupMocks();
    mockWriteContractAsync.mockRejectedValue(
      new Error("execution reverted: custom error 'AlreadyQueued()'"),
    );

    const { result } = renderHook(() => useEnterQueue(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.enter(0, 1);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe(
      'Ya estás en la cola. Espera a ser emparejado o renueva tu entrada.',
    );
    expect(result.current.canRetry).toBe(true);
  });

  it('UE.4 — InsufficientBalance maps to Spanish', async () => {
    setupMocks();
    mockWriteContractAsync.mockRejectedValue(
      new Error("execution reverted: custom error 'InsufficientBalance()'"),
    );

    const { result } = renderHook(() => useEnterQueue(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.enter(0, 1);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('No tienes saldo suficiente. Deposita USDC primero.');
  });

  it('UE.5 — tierNotActive error is mapped', async () => {
    setupMocks();
    mockWriteContractAsync.mockRejectedValue(
      new Error("execution reverted: custom error 'TierNotActive()'"),
    );

    const { result } = renderHook(() => useEnterQueue(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.enter(0, 1);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('Este nivel está desactivado ahora mismo.');
  });

  it('UE.6 — reset returns to idle', async () => {
    setupMocks();

    const { result } = renderHook(() => useEnterQueue(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    mockWriteContractAsync.mockRejectedValue(new Error('reverted'));
    await act(async () => {
      await result.current.enter(0, 1);
    });
    expect(result.current.step).toBe('failed');

    await act(async () => {
      result.current.reset();
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('UE.7 — concurrent calls are guarded', async () => {
    setupMocks();
    mockWaitForTransactionReceipt.mockReturnValue(
      new Promise((resolve) => setTimeout(() => resolve(createMockReceipt()), 500)),
    );

    const { result } = renderHook(() => useEnterQueue(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      result.current.enter(0, 1);
      result.current.enter(1, 2); // Second call should be ignored
    });

    expect(mockWriteContractAsync).toHaveBeenCalledTimes(1);
  });
});
