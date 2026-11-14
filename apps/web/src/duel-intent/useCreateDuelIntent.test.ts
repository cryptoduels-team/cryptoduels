import { act, renderHook } from '@testing-library/react';
import type { TransactionReceipt } from 'viem';
import { afterEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────────────────

const mockWriteContractAsync = vi.fn();
const mockWaitForTransactionReceipt = vi.fn();

vi.mock('wagmi', () => ({
  usePublicClient: vi.fn(() => ({ readContract: vi.fn() })),
  useWriteContract: vi.fn(),
}));

vi.mock('@/contracts/addresses', () => ({
  CHAIN_ID: 202601,
  VAULT_ADDRESS: '0xc36fb6069f7104447553415d73b25eb9ffde3cac',
}));

vi.mock('../errors', () => ({
  parseIntentError: vi.fn((err: unknown) => {
    if (err instanceof Error) {
      if (err.message.includes('User rejected')) return 'Transaction cancelled.';
      if (err.message.includes('InsufficientBalance'))
        return 'No tienes saldo suficiente. Deposita USDC primero.';
      if (err.message.includes('VrfFeeRequired'))
        return 'Falta la comisión de VRF. Asegúrate de que tu wallet envía RON con la transacción.';
      if (err.message.includes('TooManyOpenIntents'))
        return 'Ya tienes 3 intents abiertos. Espera a que uno se complete o cancela uno.';
      if (err.message.includes('PlayerInDuel')) return 'Ya tienes un duelo activo.';
    }
    return 'La transacción falló. Inténtalo de nuevo.';
  }),
}));

// Mock viem's decodeEventLog so the hook's event parsing always succeeds.
// The receipt's log topics/data are opaque to the hook — it just calls
// decodeEventLog and checks eventName === 'DuelIntentCreated'.
vi.mock('viem', async (importOriginal) => {
  const actual = await importOriginal<typeof import('viem')>();
  return {
    ...actual,
    decodeEventLog: vi.fn().mockReturnValue({
      eventName: 'DuelIntentCreated',
      args: { intentId: 42n, expiresAt: 1700000100n } as unknown as never,
    }),
  };
});

import { decodeEventLog } from 'viem';
import { usePublicClient, useWriteContract } from 'wagmi';
import { walletWrapper } from '@/test/wallet-context';
import { useCreateDuelIntent } from './useCreateDuelIntent';

const mockedUsePublicClient = vi.mocked(usePublicClient);
const mockedUseWriteContract = vi.mocked(useWriteContract);
const mockedDecodeEventLog = vi.mocked(decodeEventLog);

// ── Helpers ────────────────────────────────────────────────────────────────

const ADDRESS = '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`;
const TX_HASH =
  '0xaaaa000000000000000000000000000000000000000000000000000000000001' as `0x${string}`;

function createMockReceipt(_intentId: bigint, _expiresAt: bigint): TransactionReceipt {
  // Return a minimal receipt. decodeEventLog is mocked so the exact
  // encoding doesn't matter — what matters is that there is a log to decode.
  return {
    blockHash:
      '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
    blockNumber: 100n,
    contractAddress: null,
    cumulativeGasUsed: 21000n,
    effectiveGasPrice: 1000000000n,
    from: ADDRESS,
    gasUsed: 21000n,
    logs: [
      {
        address: '0xc36fb6069f7104447553415d73b25eb9ffde3cac' as `0x${string}`,
        topics: ['0x0000000000000000000000000000000000000000000000000000000000000001'],
        data: '0x',
        blockHash:
          '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
        blockNumber: 100n,
        transactionHash: TX_HASH,
        transactionIndex: 0,
        logIndex: 0,
        removed: false,
      },
    ],
    logsBloom:
      '0x00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
    status: 'success' as const,
    to: '0xc36fb6069f7104447553415d73b25eb9ffde3cac' as `0x${string}`,
    transactionHash: TX_HASH,
    transactionIndex: 0,
    type: 'eip1559' as const,
  };
}

function setupMocks(overrides?: {
  address?: `0x${string}` | undefined;
  intentId?: bigint;
  expiresAt?: bigint;
}) {
  // address is now sourced from WalletContext.Provider, not from wagmi useAccount.
  // The address param is no longer needed, but kept for API compatibility.

  mockedUsePublicClient.mockReturnValue({
    waitForTransactionReceipt: mockWaitForTransactionReceipt,
  } as unknown as ReturnType<typeof usePublicClient>);

  mockedUseWriteContract.mockReturnValue({
    writeContractAsync: mockWriteContractAsync,
  } as unknown as ReturnType<typeof useWriteContract>);

  // Configure the decodeEventLog mock to return the right values per test.
  mockedDecodeEventLog.mockReturnValue({
    eventName: 'DuelIntentCreated',
    args: {
      intentId: overrides?.intentId ?? 42n,
      expiresAt: overrides?.expiresAt ?? 1700000100n,
    } as unknown as never,
  } as unknown as never);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

// ── Tests ──────────────────────────────────────────────────────────────────

describe('useCreateDuelIntent', () => {
  it('initial state is idle', () => {
    setupMocks();
    const { result } = renderHook(() => useCreateDuelIntent(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.intentId).toBeUndefined();
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(false);
  });

  it('success path: extracts intentId from confirmed tx', async () => {
    const intentId = 42n;
    const expiresAt = 1700000100n;
    setupMocks({ intentId, expiresAt });
    const receipt = createMockReceipt(intentId, expiresAt);

    mockWriteContractAsync.mockResolvedValue(TX_HASH);
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const { result } = renderHook(() => useCreateDuelIntent(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    // The fee is enforced at joinDuel, not here; this exercises the error mapper.
    const vrfFee = 50_000_000_000_000_000n; // 0.05 RON

    await act(async () => {
      await result.current.create(0, 1, vrfFee);
    });

    expect(result.current.step).toBe('open');
    expect(result.current.intentId).toBe(intentId);
    expect(result.current.expiresAt).toBe(expiresAt);
    expect(result.current.error).toBeNull();
    expect(mockWriteContractAsync).toHaveBeenCalledWith(
      expect.not.objectContaining({ value: expect.anything() }),
    );
  });

  it('attaches no value: the call is not payable', async () => {
    const intentId = 7n;
    const expiresAt = 1700000200n;
    setupMocks({ intentId, expiresAt });
    const receipt = createMockReceipt(intentId, expiresAt);

    mockWriteContractAsync.mockResolvedValue(TX_HASH);
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const { result } = renderHook(() => useCreateDuelIntent(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    // Chess = gameType 3 (skill game)
    await act(async () => {
      await result.current.create(3, 1, 50_000_000_000_000_000n);
    });

    expect(mockWriteContractAsync).toHaveBeenCalledWith(
      expect.not.objectContaining({ value: expect.anything() }),
    );
    expect(result.current.step).toBe('open');
  });

  it('chance game also attaches no value — the fee is collected at join', async () => {
    const intentId = 7n;
    const expiresAt = 1700000200n;
    setupMocks({ intentId, expiresAt });
    const receipt = createMockReceipt(intentId, expiresAt);

    mockWriteContractAsync.mockResolvedValue(TX_HASH);
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const { result } = renderHook(() => useCreateDuelIntent(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    const vrfFee = 99_000_000_000_000_000n; // 0.099 RON

    await act(async () => {
      await result.current.create(0, 1, vrfFee);
    });

    expect(mockWriteContractAsync).toHaveBeenCalledWith(
      expect.not.objectContaining({ value: expect.anything() }),
    );
  });

  it('maps VrfFeeRequired from the join step to a human message', async () => {
    setupMocks();
    const vrfFee = 50_000_000_000_000_000n;
    mockWriteContractAsync.mockRejectedValue(new Error('execution reverted: VrfFeeRequired()'));

    const { result } = renderHook(() => useCreateDuelIntent(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.create(0, 1, vrfFee);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe(
      'Falta la comisión de VRF. Asegúrate de que tu wallet envía RON con la transacción.',
    );
  });

  it('InsufficientBalance maps to human message', async () => {
    setupMocks();
    const vrfFee = 50_000_000_000_000_000n;
    mockWriteContractAsync.mockRejectedValue(
      new Error('execution reverted: InsufficientBalance(address,uint256,uint256)'),
    );

    const { result } = renderHook(() => useCreateDuelIntent(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.create(0, 1, vrfFee);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('No tienes saldo suficiente. Deposita USDC primero.');
  });

  it('TooManyOpenIntents maps to human message', async () => {
    setupMocks();
    const vrfFee = 50_000_000_000_000_000n;
    mockWriteContractAsync.mockRejectedValue(
      new Error('execution reverted: TooManyOpenIntents(uint8,uint8)'),
    );

    const { result } = renderHook(() => useCreateDuelIntent(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.create(0, 1, vrfFee);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe(
      'Ya tienes 3 intents abiertos. Espera a que uno se complete o cancela uno.',
    );
  });

  it('reset returns to idle', async () => {
    setupMocks();

    const { result } = renderHook(() => useCreateDuelIntent(), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    // Simulate a failure first
    mockWriteContractAsync.mockRejectedValue(new Error('reverted'));
    await act(async () => {
      await result.current.create(0, 1, 0n);
    });

    expect(result.current.step).toBe('failed');

    // Reset
    await act(async () => {
      result.current.reset();
    });

    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('does not call create when address is undefined', async () => {
    const { result } = renderHook(() => useCreateDuelIntent(), {
      wrapper: walletWrapper({ isConnected: false }),
    });

    await act(async () => {
      await result.current.create(0, 1, 0n);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toContain('Billetera no conectada');
  });
});
