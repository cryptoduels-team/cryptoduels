/**
 * PR-11: tests for useCountdown — reset on `from` change must happen during
 * render (previous-render pattern), not via cascading setState in useEffect.
 * RED specs lock the public contract before the refactor.
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCountdown } from './useCountdown';

const SEC = 1000;

describe('useCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('initial value equals `from` when not started', () => {
    const onComplete = vi.fn();
    const { result } = renderHook(() => useCountdown(false, 5, onComplete));

    expect(result.current).toBe(5);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('decrements once per second when started', () => {
    const onComplete = vi.fn();
    const { result } = renderHook(() => useCountdown(true, 5, onComplete));

    expect(result.current).toBe(5);

    act(() => {
      vi.advanceTimersByTime(SEC);
    });
    expect(result.current).toBe(4);

    act(() => {
      vi.advanceTimersByTime(SEC * 2);
    });
    expect(result.current).toBe(2);
  });

  it('calls onComplete exactly once when reaches zero', () => {
    const onComplete = vi.fn();
    renderHook(() => useCountdown(true, 3, onComplete));

    act(() => {
      vi.advanceTimersByTime(SEC * 3);
    });
    expect(onComplete).toHaveBeenCalledOnce();

    // Extra ticks must not re-fire
    act(() => {
      vi.advanceTimersByTime(SEC * 5);
    });
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it('resets count when `from` changes while running', () => {
    const onComplete = vi.fn();
    const { result, rerender } = renderHook(
      ({ from }) => useCountdown(true, from, onComplete),
      { initialProps: { from: 10 } },
    );

    act(() => {
      vi.advanceTimersByTime(SEC * 3);
    });
    expect(result.current).toBe(7);

    // External change of `from` — must reset to new value, not stay at 7
    rerender({ from: 20 });
    expect(result.current).toBe(20);

    act(() => {
      vi.advanceTimersByTime(SEC * 2);
    });
    expect(result.current).toBe(18);
  });

  it('uses the latest onComplete callback at fire time', () => {
    const firstCallback = vi.fn();
    const secondCallback = vi.fn();

    const { rerender } = renderHook(
      ({ cb }) => useCountdown(true, 3, cb),
      { initialProps: { cb: firstCallback } },
    );

    act(() => {
      vi.advanceTimersByTime(SEC);
    });

    rerender({ cb: secondCallback });

    act(() => {
      vi.advanceTimersByTime(SEC * 3);
    });

    expect(firstCallback).not.toHaveBeenCalled();
    expect(secondCallback).toHaveBeenCalledOnce();
  });

  it('does not start countdown when shouldStart=false', () => {
    const onComplete = vi.fn();
    const { result } = renderHook(() => useCountdown(false, 5, onComplete));

    act(() => {
      vi.advanceTimersByTime(SEC * 10);
    });

    expect(result.current).toBe(5);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('clears interval on unmount (no leak)', () => {
    const onComplete = vi.fn();
    const { unmount } = renderHook(() => useCountdown(true, 5, onComplete));

    act(() => {
      vi.advanceTimersByTime(SEC);
    });

    unmount();

    expect(vi.getTimerCount()).toBe(0);

    // Even if real time passed, onComplete must never fire post-unmount
    act(() => {
      vi.advanceTimersByTime(SEC * 10);
    });
    expect(onComplete).not.toHaveBeenCalled();
  });
});
