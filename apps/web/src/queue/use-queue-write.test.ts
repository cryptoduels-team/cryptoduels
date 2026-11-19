/**
 * useQueueWrite (shared queue-write machine) — a mined-but-reverted receipt
 * must report a retryable failure, never a silent reset: a reverted
 * enterQueue left the player out of the queue, and the mapped error hint
 * ("No tienes saldo suficiente") must not be swallowed.
 */

import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { receiptWithoutEvents } from '@/test/harness-receipts';
import { HARNESS_ADDRESS, harness, type RpcAnswers } from '@/test/wagmi-harness';
import { walletWrapper } from '@/test/wallet-context';
import { useEnterQueue } from './useEnterQueue';

const VAULT = '0xc36fb6069f7104447553415d73b25eb9ffde3cac' as `0x${string}`;

function makeWrapper(answers: RpcAnswers) {
  const h = harness(answers);
  const WalletCtx = walletWrapper({ address: HARNESS_ADDRESS });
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

describe('useQueueWrite — receipt status gate', () => {
  it('UQW.1 — a reverted enterQueue receipt fails with a retry, not a silent reset', async () => {
    // waitForTransactionReceipt RESOLVES for a reverted tx: without the
    // status check the flow hits RESET (success state) and the mapped error
    // hint is never shown.
    const { Wrapper, settle } = makeWrapper({
      eth_getTransactionReceipt: receiptWithoutEvents(VAULT, '0x0'),
    });
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.enter(0, 1);
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('La transacción se revirtió. Inténtalo de nuevo.');
    expect(result.current.canRetry).toBe(true);
    expect(result.current.txHash).toBeUndefined();
  });
});
