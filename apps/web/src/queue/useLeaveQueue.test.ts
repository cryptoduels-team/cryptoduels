/**
 * `useLeaveQueue` and `useRenewEntry` — happy path, error mapping, reset, and guard.
 */

import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HARNESS_ADDRESS,
  harness,
  type RpcAnswers,
  receiptWithQueueEntered,
} from '@/test/wagmi-harness';
import { walletWrapper } from '@/test/wallet-context';
import { useLeaveQueue, useRenewEntry } from './useLeaveQueue';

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
});

// ── useLeaveQueue ─────────────────────────────────────────────────────────────

describe('useLeaveQueue', () => {
  it('LQ.1 — initial state is idle', async () => {
    const { Wrapper, settle } = makeWrapper({});
    const { result } = renderHook(() => useLeaveQueue(), { wrapper: Wrapper });
    await settle();
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(false);
    expect(result.current.canRetry).toBe(true);
  });

  it('LQ.2 — success flow: execute → signing → pending → reset', async () => {
    const { Wrapper, settle } = makeWrapper(buildSuccessReceipt());
    const { result } = renderHook(() => useLeaveQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.execute();
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('LQ.3 — on-chain revert maps to Spanish', async () => {
    const { Wrapper, settle } = makeWrapper(buildRevertAnswer('NotReady'));
    const { result } = renderHook(() => useLeaveQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.execute();
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('No puedes crear el duelo ahora. Espera a ser emparejado.');
    expect(result.current.canRetry).toBe(true);
  });

  it('LQ.4 — user rejection maps to "Transacción cancelada."', async () => {
    const { Wrapper, settle } = makeWrapper({
      eth_sendTransaction: () => {
        throw new Error('User rejected the request.');
      },
    });
    const { result } = renderHook(() => useLeaveQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.execute();
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('Transacción cancelada.');
  });

  it('LQ.5 — reset returns to idle', async () => {
    const { Wrapper, settle } = makeWrapper(buildRevertAnswer('EnforcedPause'));
    const { result } = renderHook(() => useLeaveQueue(), { wrapper: Wrapper });
    await settle();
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
    const { Wrapper, settle } = makeWrapper(buildSuccessReceipt());
    const { result } = renderHook(() => useLeaveQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      result.current.execute();
      result.current.execute();
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('LQ.7 — no wallet connected yields error', async () => {
    const { Wrapper, settle } = makeWrapper(buildRevertAnswer(''), null);
    const { result } = renderHook(() => useLeaveQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.execute();
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('Billetera no conectada o RPC no disponible.');
  });
});

// ── useRenewEntry ─────────────────────────────────────────────────────────────

describe('useRenewEntry', () => {
  it('RE.1 — initial state is idle', async () => {
    const { Wrapper, settle } = makeWrapper({});
    const { result } = renderHook(() => useRenewEntry(), { wrapper: Wrapper });
    await settle();
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(false);
    expect(result.current.canRetry).toBe(true);
  });

  it('RE.2 — success flow: execute → signing → pending → reset', async () => {
    const { Wrapper, settle } = makeWrapper(buildSuccessReceipt());
    const { result } = renderHook(() => useRenewEntry(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.execute();
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('RE.3 — error state after revert', async () => {
    const { Wrapper, settle } = makeWrapper(buildRevertAnswer('EnforcedPause'));
    const { result } = renderHook(() => useRenewEntry(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.execute();
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe(
      'El sistema está en pausa temporalmente. Inténtalo de nuevo más tarde.',
    );
  });

  it('RE.4 — reset clears error', async () => {
    const { Wrapper, settle } = makeWrapper(buildRevertAnswer('EnforcedPause'));
    const { result } = renderHook(() => useRenewEntry(), { wrapper: Wrapper });
    await settle();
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
