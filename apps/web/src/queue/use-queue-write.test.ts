/**
 * useQueueWrite (shared queue-write machine) — a mined-but-reverted receipt
 * must report a retryable failure, never a silent reset: a reverted
 * enterQueue left the player out of the queue, and the mapped error hint
 * ("No tienes saldo suficiente") must not be swallowed.
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { receiptWithoutEvents } from '@/test/harness-receipts';
import { HARNESS_TX_HASH } from '@/test/wagmi-harness';
import { makeWalletWrapper } from '@/test/wallet-context';
import { TX_REVERTED_MESSAGE } from './errors';
import { useEnterQueue } from './useEnterQueue';

const VAULT = '0xc36fb6069f7104447553415d73b25eb9ffde3cac' as `0x${string}`;

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('useQueueWrite — receipt status gate', () => {
  it('UQW.1 — a reverted enterQueue receipt fails with a retry, not a silent reset', async () => {
    // waitForTransactionReceipt RESOLVES for a reverted tx: without the
    // status check the flow hits RESET (success state) and the mapped error
    // hint is never shown.
    const { Wrapper, settle } = makeWalletWrapper({
      eth_getTransactionReceipt: receiptWithoutEvents(VAULT, '0x0'),
    });
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.enter(0, 1);
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe(TX_REVERTED_MESSAGE);
    expect(result.current.canRetry).toBe(true);
    // A reverted tx is on-chain: the hash is kept so the failed branch can
    // offer the explorer link to verify the revert.
    expect(result.current.txHash).toBe(HARNESS_TX_HASH);
  });

  it("UQW.2 — a retry does not carry a reverted attempt's hash into a pre-send failure", async () => {
    // Attempt 1: mined-but-reverted receipt → failed, hash kept (UQW.1).
    // Attempt 2: rejected signature (pre-send). The signing step must clear
    // attempt 1's hash, otherwise a pre-send failure's explorer link would
    // point at attempt 1's reverted tx.
    let sends = 0;
    const { Wrapper, settle } = makeWalletWrapper({
      eth_getTransactionReceipt: receiptWithoutEvents(VAULT, '0x0'),
      eth_sendTransaction: () => {
        sends += 1;
        if (sends === 2) throw new Error('User rejected the request.');
        return HARNESS_TX_HASH;
      },
    });
    const { result } = renderHook(() => useEnterQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.enter(0, 1);
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.txHash).toBe(HARNESS_TX_HASH);
    await act(async () => {
      await result.current.enter(0, 1);
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('Transacción cancelada.');
    expect(result.current.txHash).toBeUndefined();
  });
});
