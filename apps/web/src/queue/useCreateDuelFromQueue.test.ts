/**
 * useCreateDuelFromQueue — happy path, chance-value, skill-zero-value, NotReady.

 * Uses the same mock-based pattern as useCreateDuelIntent.test.ts.
 */

import { act, renderHook } from '@testing-library/react';
import type { TransactionReceipt } from 'viem';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { walletWrapper } from '@/test/wallet-context';
import { useCreateDuelFromQueue } from './useCreateDuelFromQueue';

// ── Mocks ──────────────────────────────────────────────────────────────────

const mockWriteContractAsync = vi.fn();
const mockWaitForTransactionReceipt = vi.fn();
const mockReadContract = vi.fn();

vi.mock('wagmi', () => ({
  usePublicClient: vi.fn(() => ({
    waitForTransactionReceipt: mockWaitForTransactionReceipt,
    readContract: mockReadContract,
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
      if (err.message.includes('NotReady'))
        return 'No puedes crear el duelo ahora. Espera a ser emparejado.';
      if (err.message.includes('InsufficientBalance'))
        return 'No tienes saldo suficiente. Deposita USDC primero.';
    }
    return 'La transacción falló. Inténtalo de nuevo.';
  }),
}));

vi.mock('viem', async (importOriginal) => {
  const actual = await importOriginal<typeof import('viem')>();
  return {
    ...actual,
    decodeEventLog: vi.fn().mockReturnValue({
      eventName: 'DuelCreated',
      args: { duelId: 42n } as unknown as never,
    }),
  };
});

const mockedUsePublicClient = vi.mocked(await import('wagmi')).usePublicClient;
const mockedUseWriteContract = vi.mocked(await import('wagmi')).useWriteContract;

// ── Helpers ────────────────────────────────────────────────────────────────

const P1 = '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`;
const P2 = '0x1111111111111111111111111111111111111111' as `0x${string}`;
const VAULT = '0xc36fb6069f7104447553415d73b25eb9ffde3cac';
const TX_HASH =
  '0xaaaa000000000000000000000000000000000000000000000000000000000001' as `0x${string}`;

function createMockReceipt(): TransactionReceipt {
  return {
    blockHash: `0x${'00'.repeat(32)}`,
    blockNumber: 100n,
    contractAddress: null,
    cumulativeGasUsed: 80000n,
    effectiveGasPrice: 1000000000n,
    from: P1,
    gasUsed: 80000n,
    logs: [
      {
        address: VAULT as `0x${string}`,
        blockHash: `0x${'00'.repeat(32)}`,
        blockNumber: 100n,
        data: '0x',
        logIndex: 0,
        removed: false,
        topics: [`0x${'aa'.repeat(32)}`, `0x${'bb'.repeat(32)}`, `0x${'cc'.repeat(32)}`] as [
          `0x${string}`,
          `0x${string}`,
          `0x${string}`,
          ...`0x${string}`[],
        ],
        transactionHash: TX_HASH,
        transactionIndex: 0,
      },
    ],
    logsBloom: `0x${'00'.repeat(256)}`,
    status: 'success' as const,
    to: VAULT as `0x${string}`,
    transactionHash: TX_HASH,
    transactionIndex: 0,
    type: 'eip1559' as const,
  };
}

function setupMocks(vrfFee: bigint = 4_100_000_000_000_000n) {
  mockedUsePublicClient.mockReturnValue({
    waitForTransactionReceipt: mockWaitForTransactionReceipt,
    readContract: mockReadContract,
  } as unknown as ReturnType<typeof mockedUsePublicClient>);
  mockedUseWriteContract.mockReturnValue({
    writeContractAsync: mockWriteContractAsync,
  } as unknown as ReturnType<typeof mockedUseWriteContract>);
  // Default vrfFee fallback
  mockReadContract.mockResolvedValue(vrfFee);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

// ── Tests ──────────────────────────────────────────────────────────────────

describe('useCreateDuelFromQueue', () => {
  it('CQ.1 — initial state is idle', () => {
    setupMocks();
    const { result } = renderHook(() => useCreateDuelFromQueue(), {
      wrapper: walletWrapper({ address: P1 }),
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(false);
  });

  it('CQ.2 — success path: creates duel, returns duelId', async () => {
    setupMocks();
    const receipt = createMockReceipt();
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const { result } = renderHook(() => useCreateDuelFromQueue(), {
      wrapper: walletWrapper({ address: P1 }),
    });

    await act(async () => {
      await result.current.create({
        p1: P1,
        p2: P2,
        gameType: 0,
        tierId: 1,
      });
    });

    expect(mockWriteContractAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: 'createDuelFromQueue',
        args: [P1, P2, 0, 1],
      }),
    );
    expect(result.current.step).toBe('idle');
    expect(result.current.duelId).toBe(42n);
    expect(result.current.error).toBeNull();
  });

  it('CQ.3 — chance game attaches the VRF fee value', async () => {
    setupMocks(4_100_000_000_000_000n); // ~0.0041 RON
    const receipt = createMockReceipt();
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const { result } = renderHook(() => useCreateDuelFromQueue(), {
      wrapper: walletWrapper({ address: P1 }),
    });

    await act(async () => {
      await result.current.create({
        p1: P1,
        p2: P2,
        gameType: 0, // CoinFlip = chance
        tierId: 1,
      });
    });

    expect(mockReadContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'vrfFeeFallback' }),
    );
    expect(mockWriteContractAsync).toHaveBeenCalledWith(
      expect.objectContaining({ value: 4_100_000_000_000_000n }),
    );
  });

  it('CQ.4 — skill game sends 0 value', async () => {
    setupMocks(4_100_000_000_000_000n);
    const receipt = createMockReceipt();
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const { result } = renderHook(() => useCreateDuelFromQueue(), {
      wrapper: walletWrapper({ address: P1 }),
    });

    await act(async () => {
      await result.current.create({
        p1: P1,
        p2: P2,
        gameType: 3, // Chess = skill
        tierId: 1,
      });
    });

    // Skill games skip the vrfFee read and send 0.
    expect(mockWriteContractAsync).toHaveBeenCalledWith(expect.objectContaining({ value: 0n }));
  });

  it('CQ.5 — NotReady error is mapped to Spanish', async () => {
    setupMocks();
    mockWriteContractAsync.mockRejectedValue(
      new Error("execution reverted: custom error 'NotReady()'"),
    );

    const { result } = renderHook(() => useCreateDuelFromQueue(), {
      wrapper: walletWrapper({ address: P1 }),
    });

    await act(async () => {
      await result.current.create({
        p1: P1,
        p2: P2,
        gameType: 0,
        tierId: 1,
      });
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('No puedes crear el duelo ahora. Espera a ser emparejado.');
  });

  it('CQ.6 — reset returns to idle', async () => {
    setupMocks();

    const { result } = renderHook(() => useCreateDuelFromQueue(), {
      wrapper: walletWrapper({ address: P1 }),
    });

    mockWriteContractAsync.mockRejectedValue(new Error('reverted'));
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 0, tierId: 1 });
    });
    expect(result.current.step).toBe('failed');

    await act(async () => {
      result.current.reset();
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('CQ.7 — no vrfFee: skill game still sends 0', async () => {
    setupMocks(0n);
    const receipt = createMockReceipt();
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const { result } = renderHook(() => useCreateDuelFromQueue(), {
      wrapper: walletWrapper({ address: P1 }),
    });

    await act(async () => {
      await result.current.create({
        p1: P1,
        p2: P2,
        gameType: 3, // Chess = skill
        tierId: 1,
      });
    });

    expect(mockWriteContractAsync).toHaveBeenCalledWith(expect.objectContaining({ value: 0n }));
  });

  it('CQ.8 — Pong (gameType 4) is a skill game, value 0', async () => {
    setupMocks(4_100_000_000_000_000n);
    const receipt = createMockReceipt();
    mockWaitForTransactionReceipt.mockResolvedValue(receipt);

    const { result } = renderHook(() => useCreateDuelFromQueue(), {
      wrapper: walletWrapper({ address: P1 }),
    });

    await act(async () => {
      await result.current.create({
        p1: P1,
        p2: P2,
        gameType: 4, // Pong = skill
        tierId: 1,
      });
    });

    expect(mockWriteContractAsync).toHaveBeenCalledWith(expect.objectContaining({ value: 0n }));
  });
});
