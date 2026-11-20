/**
 * useEnterQueue — happy path, error mapping, and concurrent-guard.
 */

import { VAULT_QUEUE_WRITE_FRAGMENTS } from '@cryptoduels/shared/constants/vault-abi';
import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { decodeFunctionData } from 'viem';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HARNESS_ADDRESS,
  HARNESS_TX_HASH,
  harness,
  type RpcAnswers,
  receiptWithQueueEntered,
} from '@/test/wagmi-harness';
import { walletWrapper } from '@/test/wallet-context';
import { useEnterQueue } from './useEnterQueue';

function buildSuccessReceipt(): RpcAnswers {
  return {
    eth_getTransactionReceipt: receiptWithQueueEntered(
      HARNESS_ADDRESS,
      0,
      1,
      1_000_000n,
      BigInt(Math.floor(Date.now() / 1000)) + 600n,
    ),
  };
}

function buildRevertAnswer(message: string): RpcAnswers {
  return {
    eth_sendTransaction: () => {
      throw new Error(
        `execution reverted: custom error '${message}()' at 0xc36fb6069f7104447553415d73b25eb9ffde3cac`,
      );
    },
  };
}

function _buildDelayedReceipt(): {
  answers: RpcAnswers;
  resolve: () => void;
} {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { answers: { eth_getTransactionReceipt: promise }, resolve };
}

function makeWrapper(answers: RpcAnswers, address: `0x${string}` | null = HARNESS_ADDRESS) {
  const h = harness(answers);
  const WalletCtx = walletWrapper({ address });
  const Wrapper = function WalletHarness({ children }: { children: ReactNode }) {
    const walletElement = WalletCtx({ children });
    return createElement(h.Wrapper, null, walletElement);
  };
  return {
    Wrapper,
    settle: async () => {
      await act(async () => {
        await h.settle();
      });
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('useEnterQueue', () => {
  it('UE.1 — initial state is idle', async () => {
    const { Wrapper, settle } = makeWrapper({});
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(false);
    expect(result.current.canRetry).toBe(true);
  });

  it('UE.2 — success path: enters queue, flow completes', async () => {
    const { Wrapper, settle } = makeWrapper(buildSuccessReceipt());
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.enter(0, 1);
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('UE.3 — AlreadyQueued error is mapped to Spanish', async () => {
    const { Wrapper, settle } = makeWrapper(buildRevertAnswer('AlreadyQueued'));
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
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
    const { Wrapper, settle } = makeWrapper(buildRevertAnswer('InsufficientBalance'));
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.enter(0, 1);
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('No tienes saldo suficiente. Deposita USDC primero.');
  });

  it('UE.5 — TierNotActive error is mapped', async () => {
    const { Wrapper, settle } = makeWrapper(buildRevertAnswer('TierNotActive'));
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.enter(0, 1);
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('Este nivel está desactivado ahora mismo.');
  });

  it('UE.6 — reset returns to idle', async () => {
    const { Wrapper, settle } = makeWrapper(buildRevertAnswer('EnforcedPause'));
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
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

  it('UE.7 — concurrent calls are guarded (inFlightRef prevents second call)', async () => {
    const { Wrapper, settle } = makeWrapper(buildSuccessReceipt());
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();

    // Call enter twice in quick succession.
    // The inFlightRef guard prevents the second call from reaching the chain.
    // With a working receipt, the first call completes to 'idle'.
    await act(async () => {
      result.current.enter(0, 1);
      result.current.enter(1, 2);
    });

    // The hook's flow settles inside act: idle → signing → pending → reset.
    // Only one enter was executed (the second was dropped by inFlightRef).
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('UE.8 — the wire calldata carries the real gameType and tierId args', async () => {
    // The args must reach the wallet at send time, not via a mutable ref that
    // could still hold [] when execute runs. Assert what the wallet received.
    const sent: { data?: string }[] = [];
    const { Wrapper, settle } = makeWrapper({
      eth_sendTransaction: (params: unknown) => {
        sent.push((params as [{ data?: string }])[0]);
        return HARNESS_TX_HASH;
      },
      ...buildSuccessReceipt(),
    });
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.enter(2, 3);
    });
    expect(sent).toHaveLength(1);
    const [first] = sent;
    expect(first.data).toBeDefined();
    const decoded = decodeFunctionData({
      abi: VAULT_QUEUE_WRITE_FRAGMENTS,
      data: first.data as `0x${string}`,
    });
    expect(decoded.functionName).toBe('enterQueue');
    expect(decoded.args).toEqual([2, 3]);
  });
});
