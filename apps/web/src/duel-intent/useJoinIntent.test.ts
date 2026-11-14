import { act, renderHook } from '@testing-library/react';
import type { TransactionReceipt } from 'viem';
import { afterEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────────────────

const mockWriteContractAsync = vi.fn();
const mockWaitForTransactionReceipt = vi.fn();
const _mockReadContract = vi.fn();
const mockReadFreshFee = vi.fn();

vi.mock('wagmi', () => ({
  usePublicClient: vi.fn(() => ({ readContract: mockReadFreshFee })),
  useWriteContract: vi.fn(),
}));

vi.mock('@/contracts/addresses', () => ({
  CHAIN_ID: 202601,
  VAULT_ADDRESS: '0xc36fb6069f7104447553415d73b25eb9ffde3cac',
}));

vi.mock('../errors', () => ({
  parseIntentError: vi.fn((err: unknown) => {
    if (err instanceof Error) {
      if (err.message.includes('User rejected')) return 'Transacción cancelada.';
      if (err.message.includes('InsufficientBalance'))
        return 'No tienes saldo suficiente. Deposita USDC primero.';
      if (err.message.includes('VrfFeeRequired'))
        return 'Falta la comisión de VRF. Asegúrate de que tu wallet envía RON con la transacción.';
      if (err.message.includes('CannotJoinOwnIntent'))
        return 'No puedes unirte a tu propio intent.';
      if (err.message.includes('IntentExpired')) return 'Este intent ya expiró.';
      if (err.message.includes('RonNotAcceptedForSkillGames'))
        return 'Los juegos de habilidad no aceptan RON. Intenta de nuevo sin RON.';
    }
    return 'La transacción falló. Inténtalo de nuevo.';
  }),
}));

vi.mock('../vault-abi', () => ({
  VAULT_INTENT_ABI: [],
  VAULT_INTENT_CREATED_EVENT_FRAGMENT: {
    anonymous: false,
    inputs: [
      { indexed: true, internalType: 'uint256', name: 'intentId', type: 'uint256' },
      { indexed: true, internalType: 'address', name: 'player', type: 'address' },
    ],
    name: 'DuelIntentCreated',
    type: 'event',
  },
  VAULT_DUEL_CREATED_FRAGMENT: {
    anonymous: false,
    inputs: [
      { indexed: true, internalType: 'uint256', name: 'duelId', type: 'uint256' },
      { indexed: true, internalType: 'address', name: 'player1', type: 'address' },
    ],
    name: 'DuelCreated',
    type: 'event',
  },
}));

vi.mock('viem', async (importOriginal) => {
  const actual = await importOriginal<typeof import('viem')>();
  return {
    ...actual,
    decodeEventLog: vi.fn().mockReturnValue({
      eventName: 'DuelCreated',
      args: { duelId: 99n } as unknown as never,
    }),
  };
});

import { decodeEventLog } from 'viem';
import { usePublicClient, useWriteContract } from 'wagmi';
import { walletWrapper } from '@/test/wallet-context';
import { useJoinIntent } from './useJoinIntent';

const mockedUsePublicClient = vi.mocked(usePublicClient);
const mockedUseWriteContract = vi.mocked(useWriteContract);
const mockedDecodeEventLog = vi.mocked(decodeEventLog);

// ── Helpers ────────────────────────────────────────────────────────────────

const ADDRESS = '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`;
const OPPONENT = '0x1111111111111111111111111111111111111111' as `0x${string}`;
const TX_HASH =
  '0xaaaa000000000000000000000000000000000000000000000000000000000001' as `0x${string}`;
const INTENT_ID = 42n;
const VRF_FEE = 50_000_000_000_000_000n; // 0.05 RON

function createMockReceipt(_duelId: bigint): TransactionReceipt {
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
      '0x00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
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
    readContract: mockReadFreshFee,
  } as unknown as ReturnType<typeof usePublicClient>);

  mockedUseWriteContract.mockReturnValue({
    writeContractAsync: mockWriteContractAsync,
  } as unknown as ReturnType<typeof useWriteContract>);

  mockReadFreshFee.mockReset();
  mockedDecodeEventLog.mockReturnValue({
    eventName: 'DuelCreated',
    args: { duelId: 99n } as unknown as never,
  } as unknown as never);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

// ── Tests ──────────────────────────────────────────────────────────────────

describe('useJoinIntent', () => {
  it('initial state is idle', () => {
    setupMocks();
    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.duelId).toBeUndefined();
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(false);
  });

  it('success path: sets open and exposes duelId from DuelCreated', async () => {
    setupMocks();
    const receipt = createMockReceipt(99n);
    mockWriteContractAsync.mockResolvedValue(TX_HASH);
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const intent = {
      player1: OPPONENT,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 0,
      open: true,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    expect(result.current.step).toBe('open');
    expect(result.current.duelId).toBe(99n);
    expect(result.current.error).toBeNull();
  });

  it('chance game sends value = vrfFee', async () => {
    setupMocks();
    const receipt = createMockReceipt(99n);
    mockWriteContractAsync.mockResolvedValue(TX_HASH);
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const intent = {
      player1: OPPONENT,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 0, // CoinFlip — chance game
      open: true,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    expect(mockWriteContractAsync).toHaveBeenCalledWith(
      expect.objectContaining({ value: VRF_FEE }),
    );
  });

  it('refuses a chance join when the fee could not be read', async () => {
    setupMocks();
    mockWriteContractAsync.mockClear();

    const intent = {
      player1: OPPONENT,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 0, // CoinFlip — a chance game needs the fee
      open: true,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, undefined), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    // Sending 0 reverts on chain and guessing overpays: refuse instead.
    expect(mockWriteContractAsync).not.toHaveBeenCalled();
    expect(result.current.error).toMatch(/comisión/i);
  });

  it('refuses to sign when the fee cannot be re-checked', async () => {
    setupMocks();
    mockReadFreshFee.mockRejectedValue(new Error('rpc down'));
    mockWriteContractAsync.mockClear();

    const intent = {
      player1: OPPONENT,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 0, // CoinFlip — chance game
      open: true,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    // Falling back to the fee on screen would underpay if the chain moved, and
    // the shortfall lands on the keeper, not on the player who agreed to pay.
    expect(mockWriteContractAsync).not.toHaveBeenCalled();
    expect(result.current.error).toMatch(/comisión/i);
  });

  it('sends the fee read at signing time, not the one displayed', async () => {
    setupMocks();
    mockWriteContractAsync.mockResolvedValue(TX_HASH);
    mockWaitForTransactionReceipt.mockResolvedValue(createMockReceipt(99n));
    // The panel was rendered with 0.01; the chain now says 0.02.
    mockReadFreshFee.mockResolvedValue(20_000_000_000_000_000n);

    const intent = {
      player1: OPPONENT,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 0, // CoinFlip — chance game
      open: true,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    expect(mockWriteContractAsync).toHaveBeenCalledWith(
      expect.objectContaining({ value: 20_000_000_000_000_000n }),
    );
  });

  it('skill game sends value: 0n', async () => {
    setupMocks();
    const receipt = createMockReceipt(99n);
    mockWriteContractAsync.mockResolvedValue(TX_HASH);
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const intent = {
      player1: OPPONENT,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 3, // Chess — skill game
      open: true,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    expect(mockWriteContractAsync).toHaveBeenCalledWith(expect.objectContaining({ value: 0n }));
  });

  it('CannotJoinOwnIntent → Spanish message', async () => {
    setupMocks();
    mockWriteContractAsync.mockRejectedValue(
      new Error('execution reverted: CannotJoinOwnIntent()'),
    );

    const intent = {
      player1: ADDRESS, // same as connected address
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 0,
      open: true,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('No puedes unirte a tu propio intent.');
  });

  it('IntentExpired → Spanish message', async () => {
    setupMocks();
    mockWriteContractAsync.mockRejectedValue(new Error('execution reverted: IntentExpired()'));

    const intent = {
      player1: OPPONENT,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) - 10n, // already expired
      tier: 1,
      gameType: 0,
      open: true,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('Este intent ya expiró.');
  });

  it('IntentNotOpen → Spanish message', async () => {
    setupMocks();
    mockWriteContractAsync.mockRejectedValue(new Error('execution reverted: IntentNotOpen()'));

    const intent = {
      player1: OPPONENT,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 0,
      open: false,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('Este intent ya no está abierto.');
  });

  it('InsufficientBalance → Spanish message', async () => {
    setupMocks();
    mockWriteContractAsync.mockRejectedValue(
      new Error('execution reverted: InsufficientBalance(address,uint256,uint256)'),
    );

    const intent = {
      player1: OPPONENT,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 0,
      open: true,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('No tienes saldo suficiente. Deposita USDC primero.');
  });

  it('RonNotAcceptedForSkillGames → Spanish message', async () => {
    setupMocks();
    mockWriteContractAsync.mockRejectedValue(
      new Error('execution reverted: RonNotAcceptedForSkillGames()'),
    );

    const intent = {
      player1: OPPONENT,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 3, // Chess — skill game
      open: true,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe(
      'Los juegos de habilidad no aceptan RON. Intenta de nuevo sin RON.',
    );
  });

  it('user rejection → "Transacción cancelada."', async () => {
    setupMocks();
    mockWriteContractAsync.mockRejectedValue(new Error('User rejected the transaction'));

    const intent = {
      player1: OPPONENT,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 0,
      open: true,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('Transacción cancelada.');
  });

  it('no wallet → refuses without calling the write', async () => {
    const intent = {
      player1: OPPONENT,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 0,
      open: true,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ isConnected: false }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toContain('Billetera no conectada');
    expect(mockWriteContractAsync).not.toHaveBeenCalled();
  });

  it('pre-conditions: own intent does not send a tx', async () => {
    setupMocks();

    const intent = {
      player1: ADDRESS,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 0,
      open: true,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('No puedes unirte a tu propio intent.');
    expect(mockWriteContractAsync).not.toHaveBeenCalled();
  });

  it('pre-conditions: expired intent does not send a tx', async () => {
    setupMocks();

    const intent = {
      player1: OPPONENT,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) - 10n,
      tier: 1,
      gameType: 0,
      open: true,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('Este intent ya expiró.');
    expect(mockWriteContractAsync).not.toHaveBeenCalled();
  });

  it('pre-conditions: not open intent does not send a tx', async () => {
    setupMocks();

    const intent = {
      player1: OPPONENT,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 0,
      open: false,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await act(async () => {
      await result.current.join(intent);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('Este intent ya no está abierto.');
    expect(mockWriteContractAsync).not.toHaveBeenCalled();
  });

  it('reset returns to idle', async () => {
    setupMocks();

    const intent = {
      player1: OPPONENT,
      amount: 1_000_000n,
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 0,
      open: true,
    };

    const { result } = renderHook(() => useJoinIntent(INTENT_ID, VRF_FEE), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    // Cause a failure first
    mockWriteContractAsync.mockRejectedValue(new Error('reverted'));

    await act(async () => {
      await result.current.join(intent);
    });

    expect(result.current.step).toBe('failed');

    // Reset
    act(() => {
      result.current.reset();
    });

    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
  });
});
