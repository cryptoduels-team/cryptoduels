import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { makeMatchmakingHarness } from '@/test/matchmaking-harness';
import { makeWalletValue } from '@/test/wallet-context';
import { WalletContext } from '@/wallet/context/WalletContext';
import type { EnterQueueWriter } from './useMatchmakingEntry';
import { useMatchmakingEntry } from './useMatchmakingEntry';

// The hook takes the queue writer as an injection seam (same pattern as
// QueueIdleCard's enterQueue prop): no own-module mocks, the tests script the
// writer directly and assert behavior through the hook's output.
function wireWriter(overrides: Partial<EnterQueueWriter> = {}) {
  const writer: EnterQueueWriter = {
    step: 'idle',
    error: null,
    txHash: undefined,
    enter: async () => true,
    reset: () => {},
    ...overrides,
  };
  return writer;
}

const TEST_ADDR = '0xabc1234567890abcdef1234567890abcdef12345' as const;

describe('useMatchmakingEntry', () => {
  it('E1 — signs the entry and reports ready only after the receipt', async () => {
    const writer = wireWriter({
      enter: async () => {
        // Mirror the shared write machine: pending while in flight, reset on success.
        writer.step = 'pending';
        await Promise.resolve();
        writer.step = 'idle';
        return true;
      },
    });
    const { result } = renderHook(() => useMatchmakingEntry(0, 1, writer), {
      wrapper: makeMatchmakingHarness(
        ({ children: kids }: { children: ReactNode }) => (
          <WalletContext.Provider value={makeWalletValue({ address: TEST_ADDR })}>
            {kids}
          </WalletContext.Provider>
        ),
        ({ children: kids }: { children: ReactNode }) => <>{kids}</>,
      ).Wrapper,
    });

    expect(result.current.entryReady).toBe(false);
    expect(result.current.phase).toBe('idle');

    let confirmed = false;
    await act(async () => {
      confirmed = await result.current.signEntry();
    });

    expect(confirmed).toBe(true);
    expect(result.current.entryReady).toBe(true);
    expect(result.current.phase).toBe('ready');
  });

  it('E2 — a rejected write never arms the search: failed phase, no ready', async () => {
    const writer = wireWriter({
      step: 'failed',
      error: 'Fondos insuficientes en el vault.',
      enter: async () => {
        writer.step = 'failed';
        return false;
      },
    });
    const { result } = renderHook(() => useMatchmakingEntry(0, 1, writer), {
      wrapper: makeMatchmakingHarness(
        ({ children: kids }: { children: ReactNode }) => (
          <WalletContext.Provider value={makeWalletValue({ address: TEST_ADDR })}>
            {kids}
          </WalletContext.Provider>
        ),
        ({ children: kids }: { children: ReactNode }) => <>{kids}</>,
      ).Wrapper,
    });

    let confirmed = true;
    await act(async () => {
      confirmed = await result.current.signEntry();
    });

    expect(confirmed).toBe(false);
    expect(result.current.entryReady).toBe(false);
    await waitFor(() => expect(result.current.phase).toBe('failed'));
    expect(result.current.error).toBe('Fondos insuficientes en el vault.');
  });

  it('E3 — an unverified write (wallet accepted, receipt unknown) blocks the join too', async () => {
    const writer = wireWriter({
      step: 'sent',
      txHash: '0xabc' as const,
      enter: async () => {
        writer.step = 'sent';
        return false;
      },
    });
    const { result } = renderHook(() => useMatchmakingEntry(0, 1, writer), {
      wrapper: makeMatchmakingHarness(
        ({ children: kids }: { children: ReactNode }) => (
          <WalletContext.Provider value={makeWalletValue({ address: TEST_ADDR })}>
            {kids}
          </WalletContext.Provider>
        ),
        ({ children: kids }: { children: ReactNode }) => <>{kids}</>,
      ).Wrapper,
    });

    let confirmed = true;
    await act(async () => {
      confirmed = await result.current.signEntry();
    });

    expect(confirmed).toBe(false);
    expect(result.current.entryReady).toBe(false);
    expect(result.current.phase).toBe('sent');
  });

  it('E4 — signing twice does not double-sign: the second call is a no-op', async () => {
    let calls = 0;
    const writer = wireWriter({
      enter: async () => {
        calls += 1;
        return true;
      },
    });
    const { result } = renderHook(() => useMatchmakingEntry(0, 1, writer), {
      wrapper: makeMatchmakingHarness(
        ({ children: kids }: { children: ReactNode }) => (
          <WalletContext.Provider value={makeWalletValue({ address: TEST_ADDR })}>
            {kids}
          </WalletContext.Provider>
        ),
        ({ children: kids }: { children: ReactNode }) => <>{kids}</>,
      ).Wrapper,
    });

    await act(async () => {
      await result.current.signEntry();
    });
    await act(async () => {
      await result.current.signEntry();
    });

    expect(calls).toBe(1);
  });
});
