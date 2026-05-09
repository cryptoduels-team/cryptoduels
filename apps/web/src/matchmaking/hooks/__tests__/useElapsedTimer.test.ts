/**
 * useElapsedTimer — timer leak prevention tests.
 *
 * Validates that the elapsed timer (1-second tick counter for matchmaking
 * "searching" UX) is always cleaned up on unmount and toggles correctly.
 *
 * Pattern follows S12 (useCountdown) tests — same bug shape, different
 * timer. Original LiveMatchmaking inline `setInterval` had no explicit
 * cleanup in the effect that created it; the cleanup lived in 3 other
 * effects (useMountEffect, matchPhase=matched, ALREADY_IN_DUEL). That
 * worked but violated Rules of React (each effect must clean up what it
 * creates) and was fragile.
 *
 * Fix: extract useElapsedTimer hook with self-contained cleanup.
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useElapsedTimer } from '../useElapsedTimer';

describe('useElapsedTimer — leak prevention', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('E1.1 — active timer ticks every second', () => {
    const { result } = renderHook(() => useElapsedTimer(true));

    expect(result.current).toBe(0);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toBe(1000);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current).toBe(3000);
  });

  it('E1.2 — inactive timer does not tick', () => {
    const { result } = renderHook(() => useElapsedTimer(false));

    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(result.current).toBe(0);
  });

  it('E1.3 — unmount during active count: interval is cleaned up (no leak)', () => {
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');

    const { unmount } = renderHook(() => useElapsedTimer(true));

    expect(setIntervalSpy).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    unmount();

    expect(clearIntervalSpy).toHaveBeenCalled();

    setIntervalSpy.mockRestore();
    clearIntervalSpy.mockRestore();
  });

  it('E1.4 — rapid mount/unmount cycle: no leaked intervals', () => {
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');

    for (let i = 0; i < 10; i++) {
      const { unmount } = renderHook(() => useElapsedTimer(true));
      unmount();
    }

    expect(setIntervalSpy.mock.calls.length).toBe(clearIntervalSpy.mock.calls.length);

    setIntervalSpy.mockRestore();
    clearIntervalSpy.mockRestore();
  });

  it('E1.5 — active transitions false→true: starts counting from 0', () => {
    const { result, rerender } = renderHook(({ active }) => useElapsedTimer(active), {
      initialProps: { active: false },
    });

    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(result.current).toBe(0);

    rerender({ active: true });

    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(result.current).toBe(2000);
  });

  it('E1.6 — active transitions true→false: stops counting and clears interval', () => {
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');

    const { result, rerender } = renderHook(({ active }) => useElapsedTimer(active), {
      initialProps: { active: true },
    });

    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(result.current).toBe(2000);

    rerender({ active: false });

    expect(clearIntervalSpy).toHaveBeenCalled();

    // After deactivation, advancing time should NOT mutate result
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    // Note: result resets to 0 on transition because the effect re-runs
    // with `active: false` and bails before setInterval. We accept this:
    // the matchmaking UI only reads elapsedMs while searching.
    expect(result.current).toBe(0);

    clearIntervalSpy.mockRestore();
  });
});
