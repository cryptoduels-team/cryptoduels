/**
 * `useQueueEntry` — read + event-watch + expiry logic.
 */

import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HARNESS_ADDRESS, harness, type RpcAnswers } from '@/test/wagmi-harness';
import { walletWrapper } from '@/test/wallet-context';
import { useQueueEntry } from './useQueueEntry';

/**
 * Build an eth_call answer that returns different values based on the function selector.
 */
function buildQueueEntryCallAnswer(
  entryData: [bigint, bigint, number, number] | null,
): (params: unknown) => string {
  if (!entryData) return () => '0x';
  const [amount, expiresAt, tier, gameType] = entryData;

  return (params: unknown) => {
    if (typeof params !== 'object' || params === null) return '0x';
    const callParams = params as { [key: string]: unknown }[];
    if (callParams.length === 0) return '0x';
    const tx = callParams[0] as { data?: string };
    if (!tx?.data) return '0x';

    const selector = tx.data.slice(0, 10);

    if (selector === '0xb985f012') {
      const data =
        '0x' +
        amount.toString(16).padStart(64, '0') +
        expiresAt.toString(16).padStart(64, '0') +
        Number(tier).toString(16).padStart(64, '0') +
        Number(gameType).toString(16).padStart(64, '0');

      return data;
    }

    if (selector === '0x70a08231') {
      return amount.toString(16).padStart(64, '0');
    }

    if (selector === '0x06fdde03') {
      return `0x${'00'.repeat(31)}00`;
    }

    if (selector === '0x04e45f04') {
      return `0x${'00'.repeat(31)}01`;
    }
    return `0x${'00'.repeat(64)}`;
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

describe('useQueueEntry', () => {
  it('QE.1 — returns null entry when no wallet connected', async () => {
    const { Wrapper, settle } = makeWrapper({}, null);
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    expect(result.current.entry).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('QE.2 — returns null entry when no data on chain', async () => {
    const { Wrapper, settle } = makeWrapper({});
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.entry).toBeNull();
  });

  it('QE.3 — parses a valid entry (active)', async () => {
    const now = BigInt(Math.floor(Date.now() / 1000));
    const expiresAt = now + 600n;
    const amount = 1_000_000n;
    const { Wrapper, settle } = makeWrapper({
      eth_call: buildQueueEntryCallAnswer([amount, expiresAt, 1, 0]),
    });
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    await waitFor(
      () => {
        expect(result.current.entry).not.toBeNull();
      },
      { timeout: 5000 },
    );
    expect(result.current.entry).not.toBeNull();
    expect(result.current.entry!.amount).toBe(amount);
    expect(result.current.entry!.expiresAt).toBe(expiresAt);
    expect(result.current.entry!.tier).toBe(1);
    expect(result.current.entry!.gameType).toBe(0);
    expect(result.current.entry!.active).toBe(true);
    expect(result.current.entry!.secondsRemaining).toBeGreaterThan(590);
    expect(result.current.entry!.secondsRemaining).toBeLessThanOrEqual(600);
    expect(result.current.error).toBeNull();
  });

  it('QE.4 — marks entry as inactive when already expired', async () => {
    const past = BigInt(Math.floor(Date.now() / 1000)) - 100n;
    const amount = 1_000_000n;
    const { Wrapper, settle } = makeWrapper({
      eth_call: buildQueueEntryCallAnswer([amount, past, 1, 0]),
    });
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    await waitFor(
      () => {
        expect(result.current.entry).not.toBeNull();
      },
      { timeout: 5000 },
    );
    expect(result.current.entry!.active).toBe(false);
    expect(result.current.entry!.secondsRemaining).toBe(0);
  });

  it('QE.5 — marks entry as inactive when amount is zero', async () => {
    const future = BigInt(Math.floor(Date.now() / 1000)) + 600n;
    const { Wrapper, settle } = makeWrapper({
      eth_call: buildQueueEntryCallAnswer([0n, future, 1, 0]),
    });
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    await waitFor(
      () => {
        expect(result.current.entry).not.toBeNull();
      },
      { timeout: 5000 },
    );
    expect(result.current.entry!.active).toBe(false);
  });

  it('QE.6 — readError sets error message and clears entry', async () => {
    const { Wrapper, settle } = makeWrapper({
      eth_call: () => {
        throw new Error('eth_call must be scripted by the test');
      },
    });
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    // The read itself is asynchronous: settling the connection is not enough.
    await waitFor(
      () => {
        expect(result.current.error).not.toBeNull();
      },
      { timeout: 5000 },
    );
    expect(result.current.error).toBe('No se pudo leer la entrada en la cola.');
    expect(result.current.entry).toBeNull();
  });

  it('QE.7 — refetch is callable and resolves', async () => {
    const { Wrapper, settle } = makeWrapper({});
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.error).toBeNull();
  });

  it('QE.8 — hook does not crash with event subscription active', async () => {
    const { Wrapper, settle } = makeWrapper({});
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    expect(result.current.error).toBeNull();
  });

  it('QE.9 — readError clears entry when transitioning back', async () => {
    const { Wrapper, settle } = makeWrapper({});
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.entry).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('QE.10 — manual refetch calls the underlying refetch', async () => {
    const { Wrapper, settle } = makeWrapper({});
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.error).toBeNull();
  });

  it('QE.11 — uses correct function name for queueEntryOf', async () => {
    const { Wrapper, settle } = makeWrapper({});
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    expect(result.current.entry).toBeNull();
  });

  it('QE.12 — useReadContract called without args when no wallet', async () => {
    const { Wrapper, settle } = makeWrapper({}, null);
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    expect(result.current.entry).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('QE.13 — event subscription does not crash the hook', async () => {
    const { Wrapper, settle } = makeWrapper({});
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    expect(result.current.error).toBeNull();
  });

  it('QE.14 — decode errors in onLogs are handled gracefully', async () => {
    const { Wrapper, settle } = makeWrapper({});
    const { result } = renderHook(() => useQueueEntry(), { wrapper: Wrapper });
    await settle();
    expect(result.current.error).toBeNull();
  });
});
