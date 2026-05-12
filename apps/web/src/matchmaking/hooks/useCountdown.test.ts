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

  it('resets to `from` on shouldStart rising edge without `from` change (R2 H2)', () => {
    const onComplete = vi.fn();
    const { result, rerender } = renderHook(
      ({ start }) => useCountdown(start, 10, onComplete),
      { initialProps: { start: true } },
    );

    act(() => {
      vi.advanceTimersByTime(SEC * 3);
    });
    expect(result.current).toBe(7);

    rerender({ start: false });
    // count frozen at 7 — countdown paused, no reset until next activation
    expect(result.current).toBe(7);

    rerender({ start: true });
    // Rising edge must reset immediately to `from`, NOT linger at 7
    expect(result.current).toBe(10);

    act(() => {
      vi.advanceTimersByTime(SEC * 2);
    });
    expect(result.current).toBe(8);
  });

  it('logs error and does not loop for NaN `from` (R2 F1)', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onComplete = vi.fn();
    const { result } = renderHook(() => useCountdown(true, Number.NaN, onComplete));

    expect(errorSpy).toHaveBeenCalledWith(
      '[useCountdown] invalid `from`',
      expect.objectContaining({ from: Number.NaN }),
    );

    // The hook runs but the count stays NaN — caller must fix upstream
    expect(Number.isNaN(result.current)).toBe(true);

    errorSpy.mockRestore();
  });

  it('logs error for from < 1 (R2 F1)', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onComplete = vi.fn();
    renderHook(() => useCountdown(true, 0, onComplete));

    expect(errorSpy).toHaveBeenCalledWith(
      '[useCountdown] invalid `from`',
      expect.objectContaining({ from: 0 }),
    );

    errorSpy.mockRestore();
  });

  it('handles simultaneous `from` and `shouldStart` change in one rerender (R2 M1)', () => {
    const onComplete = vi.fn();
    const { result, rerender } = renderHook(
      ({ start, from }) => useCountdown(start, from, onComplete),
      { initialProps: { start: true, from: 10 } },
    );

    act(() => {
      vi.advanceTimersByTime(SEC * 2);
    });
    expect(result.current).toBe(8);

    // Both props change at once — should reset to new `from`
    rerender({ start: true, from: 20 });
    expect(result.current).toBe(20);
  });

  it('survives unmount during a tick handler firing (R2 M1)', () => {
    const onComplete = vi.fn();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = renderHook(() => useCountdown(true, 5, onComplete));

    // Advance just under one tick, then unmount mid-flight
    act(() => {
      vi.advanceTimersByTime(SEC - 1);
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(SEC * 5);
    });

    expect(vi.getTimerCount()).toBe(0);
    expect(onComplete).not.toHaveBeenCalled();
    // No "Can't perform a React state update on unmounted component" errors
    const reactWarnings = errorSpy.mock.calls.filter((args) =>
      String(args[0]).includes('unmounted component'),
    );
    expect(reactWarnings).toHaveLength(0);

    errorSpy.mockRestore();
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
