/**
 * PR-11: tests for useElapsedTimer — reset on active=false must happen
 * during render (previous-render pattern), not via cascading setState in
 * useEffect. RED specs lock the public contract before the refactor.
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useElapsedTimer } from './useElapsedTimer';

const TICK_MS = 1000;

describe('useElapsedTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts at 0 when active=true initially', () => {
    const { result } = renderHook(({ active }) => useElapsedTimer(active), {
      initialProps: { active: true },
    });

    expect(result.current).toBe(0);
  });

  it('starts at 0 when active=false initially', () => {
    const { result } = renderHook(({ active }) => useElapsedTimer(active), {
      initialProps: { active: false },
    });

    expect(result.current).toBe(0);
  });

  it('ticks by TICK_MS every interval while active=true', () => {
    const { result } = renderHook(() => useElapsedTimer(true));

    expect(result.current).toBe(0);

    act(() => {
      vi.advanceTimersByTime(TICK_MS);
    });
    expect(result.current).toBe(TICK_MS);

    act(() => {
      vi.advanceTimersByTime(TICK_MS * 3);
    });
    expect(result.current).toBe(TICK_MS * 4);
  });

  it('resets to 0 when active transitions true → false', () => {
    const { result, rerender } = renderHook(
      ({ active }) => useElapsedTimer(active),
      { initialProps: { active: true } },
    );

    act(() => {
      vi.advanceTimersByTime(TICK_MS * 5);
    });
    expect(result.current).toBe(TICK_MS * 5);

    rerender({ active: false });
    expect(result.current).toBe(0);
  });

  it('stops ticking after active becomes false', () => {
    const { result, rerender } = renderHook(
      ({ active }) => useElapsedTimer(active),
      { initialProps: { active: true } },
    );

    act(() => {
      vi.advanceTimersByTime(TICK_MS * 2);
    });
    expect(result.current).toBe(TICK_MS * 2);

    rerender({ active: false });

    act(() => {
      vi.advanceTimersByTime(TICK_MS * 10);
    });
    expect(result.current).toBe(0);
  });

  it('restarts from 0 when active transitions false → true', () => {
    const { result, rerender } = renderHook(
      ({ active }) => useElapsedTimer(active),
      { initialProps: { active: false } },
    );

    expect(result.current).toBe(0);

    rerender({ active: true });
    act(() => {
      vi.advanceTimersByTime(TICK_MS * 3);
    });
    expect(result.current).toBe(TICK_MS * 3);
  });

  it('survives unmount mid-tick without state-update-on-unmounted warnings (R2 M1)', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = renderHook(() => useElapsedTimer(true));

    // Unmount partway through a tick window
    act(() => {
      vi.advanceTimersByTime(TICK_MS - 1);
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(TICK_MS * 3);
    });

    expect(vi.getTimerCount()).toBe(0);
    const reactWarnings = errorSpy.mock.calls.filter((args) =>
      String(args[0]).includes('unmounted component'),
    );
    expect(reactWarnings).toHaveLength(0);
    errorSpy.mockRestore();
  });

  it('clears interval on unmount (no leaked ticks after unmount)', () => {
    const { result, unmount } = renderHook(() => useElapsedTimer(true));

    act(() => {
      vi.advanceTimersByTime(TICK_MS);
    });
    expect(result.current).toBe(TICK_MS);

    unmount();

    act(() => {
      vi.advanceTimersByTime(TICK_MS * 5);
    });
    // result.current snapshot after unmount stays at last value; no setState calls
    // should be queued. vi.useFakeTimers + no further ticks proves cleanup ran.
    expect(vi.getTimerCount()).toBe(0);
  });
});
