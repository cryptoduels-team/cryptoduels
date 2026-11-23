import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useEnterQueue } from '@/queue/useEnterQueue';
import { useMatchmakingEntry } from './useMatchmakingEntry';

// Mock at the hook boundary (public interface of the queue module), not at
// wagmi internals — the harness pattern pinned by wagmi-harness.tsx.
vi.mock('@/queue/useEnterQueue', () => ({
  useEnterQueue: vi.fn(),
}));

const mockUseEnterQueue = vi.mocked(useEnterQueue);

function wireEnterQueue(overrides: Partial<ReturnType<typeof useEnterQueue>> = {}) {
  const impl = {
    step: 'idle' as ReturnType<typeof useEnterQueue>['step'],
    error: null,
    txHash: undefined,
    // The write machine's execute: resolve(true) = receipt confirmed.
    enter: vi.fn(async () => true),
    reset: vi.fn(),
    isBusy: false,
    canRetry: true,
    ...overrides,
  };
  mockUseEnterQueue.mockReturnValue(impl);
  return impl;
}

describe('useMatchmakingEntry', () => {
  it('E1 — signs the entry and reports ready only after the receipt', async () => {
    const q = wireEnterQueue();
    const { result } = renderHook(() => useMatchmakingEntry(0, 1));

    expect(result.current.entryReady).toBe(false);
    expect(result.current.phase).toBe('idle');

    let confirmed = false;
    await act(async () => {
      confirmed = await result.current.signEntry();
    });

    expect(q.enter).toHaveBeenCalledWith(0, 1);
    expect(q.enter).toHaveBeenCalledTimes(1);
    expect(confirmed).toBe(true);
    expect(result.current.entryReady).toBe(true);
    expect(result.current.phase).toBe('ready');
  });

  it('E2 — a rejected write never arms the search: failed phase, no ready', async () => {
    wireEnterQueue({
      enter: vi.fn(async () => false),
      step: 'failed',
      error: 'Fondos insuficientes en el vault.',
    });
    const { result } = renderHook(() => useMatchmakingEntry(0, 1));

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
    wireEnterQueue({
      enter: vi.fn(async () => false),
      step: 'sent',
      txHash: '0xabc',
    });
    const { result } = renderHook(() => useMatchmakingEntry(0, 1));

    let confirmed = true;
    await act(async () => {
      confirmed = await result.current.signEntry();
    });

    expect(confirmed).toBe(false);
    expect(result.current.entryReady).toBe(false);
    expect(result.current.phase).toBe('sent');
  });

  it('E4 — signing twice does not double-sign: the second call is a no-op', async () => {
    const q = wireEnterQueue();
    const { result } = renderHook(() => useMatchmakingEntry(0, 1));

    await act(async () => {
      await result.current.signEntry();
    });
    await act(async () => {
      await result.current.signEntry();
    });

    expect(q.enter).toHaveBeenCalledTimes(1);
  });
});
