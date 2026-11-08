/**
 * The dice phase machine on its own, against the real timers.
 *
 * `DiceAnimation.test.tsx` mocks this hook, so the reduced-motion rule had no
 * test that could fail: the assertion was `toBeTruthy()` on a stub that renders
 * regardless of phase. This file owns the rule instead.
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDicePhaseSequence } from '@/games/dice/useDicePhaseSequence';

describe('useDicePhaseSequence', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('DPS.1 — starts in suspense and reaches feedback when motion is allowed', () => {
    const onComplete = vi.fn();
    const { result } = renderHook(() => useDicePhaseSequence({ forceSkip: false, onComplete }));

    expect(result.current).toBe('suspense');

    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    expect(result.current).toBe('feedback');
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('DPS.2 — reduced motion shows the result at once and completes after 500 ms', () => {
    const onComplete = vi.fn();
    const { result } = renderHook(() => useDicePhaseSequence({ forceSkip: true, onComplete }));

    // No suspense, no tumble: the phase is already the outcome.
    expect(result.current).toBe('feedback');
    expect(onComplete).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(499);
    });
    expect(onComplete).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('DPS.3 — a preference that turns on mid-sequence takes over instead of finishing the show', () => {
    const onComplete = vi.fn();
    const { result, rerender } = renderHook(
      ({ forceSkip }: { forceSkip: boolean }) => useDicePhaseSequence({ forceSkip, onComplete }),
      { initialProps: { forceSkip: false } },
    );

    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    rerender({ forceSkip: true });

    expect(result.current).toBe('feedback');

    act(() => {
      vi.advanceTimersByTime(500);
    });
    // Once, not twice: the previous chain must have been cleared.
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('DPS.4 — unmounting mid-sequence clears the timers', () => {
    const onComplete = vi.fn();
    const { unmount } = renderHook(() => useDicePhaseSequence({ forceSkip: false, onComplete }));

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(onComplete).not.toHaveBeenCalled();
  });
});
