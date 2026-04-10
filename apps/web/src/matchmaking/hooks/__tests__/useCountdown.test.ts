/**
 * S12: LiveMatchmaking countdown timer leak test.
 *
 * Validates that the countdown interval is always cleaned up on unmount,
 * even if unmount happens immediately after the interval is created.
 *
 * Original bug: In LiveMatchmaking.tsx, the countdown setInterval was
 * created inside a useEffect but cleanup only existed in useMountEffect.
 * If the component unmounted during the one-tick gap between setInterval()
 * creation and countdownRef.current assignment, the interval leaked.
 *
 * Fix: Added cleanup return to the matchPhase useEffect + extracted
 * useCountdown hook with proper cleanup.
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCountdown } from '../useCountdown';

describe('S12: useCountdown timer leak prevention', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('S12.1 — unmount during active countdown: interval is cleaned up (no leak)', () => {
    const onComplete = vi.fn();
    const { unmount } = renderHook(() => useCountdown(true, 3, onComplete));

    // Advance 1 tick — countdown is active
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    // Unmount mid-countdown
    unmount();

    // Advance past the remaining time — onComplete should NOT fire (unmounted)
    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(onComplete).not.toHaveBeenCalled();
  });

  it('S12.2 — countdown completes normally: onComplete fires at 0', () => {
    const onComplete = vi.fn();
    const { result } = renderHook(() => useCountdown(true, 3, onComplete));

    expect(result.current).toBe(3);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toBe(2);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toBe(1);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('S12.3 — shouldStart=false: no interval created', () => {
    const onComplete = vi.fn();
    renderHook(() => useCountdown(false, 3, onComplete));

    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(onComplete).not.toHaveBeenCalled();
  });

  it('S12.4 — rapid mount/unmount cycle: no leaked intervals', () => {
    const onComplete = vi.fn();

    // Mount and immediately unmount 10 times
    for (let i = 0; i < 10; i++) {
      const { unmount } = renderHook(() => useCountdown(true, 3, onComplete));
      unmount();
    }

    // If intervals leaked, onComplete would fire multiple times
    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    expect(onComplete).not.toHaveBeenCalled();
  });

  it('S12.5 — shouldStart transitions from false to true: countdown starts', () => {
    const onComplete = vi.fn();
    const { rerender, result } = renderHook(({ start }) => useCountdown(start, 2, onComplete), {
      initialProps: { start: false },
    });

    // Not started yet
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onComplete).not.toHaveBeenCalled();

    // Now start
    rerender({ start: true });

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toBe(1);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
