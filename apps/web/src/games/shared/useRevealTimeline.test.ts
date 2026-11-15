/**
 * The reveal timeline shared by Higher/Lower and Rock-Paper-Scissors.
 *
 * Neither game had a test for the hook itself: `HigherLowerAnimation` covers its
 * own path, but the hook is the single place where a regression would hit two
 * games at once, and nothing proved that unmounting mid-sequence cancels the
 * chain or that the preference takes over while it is running.
 *
 * The motion preference is controlled via the `data-reduce-motion` attribute on
 * `document.documentElement` (set in beforeEach/afterEach), which the production
 * `usePrefersReducedMotion` hook reads before falling back to matchMedia. This
 * avoids mocking our own source code while still giving tests precise control.
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { REVEAL_STEPS, useRevealTimeline } from '@/games/shared/useRevealTimeline';

const TOTAL_MS = REVEAL_STEPS.reduce((sum, step) => sum + step.delayMs, 0);

describe('useRevealTimeline', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Default: not reduced motion.
    document.documentElement.setAttribute('data-reduce-motion', 'false');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('URT.1 — walks every phase in order and completes once', () => {
    const seen: string[] = [];
    const onComplete = vi.fn();
    renderHook(() => useRevealTimeline((phase) => seen.push(phase), onComplete));

    act(() => {
      vi.advanceTimersByTime(TOTAL_MS);
    });

    expect(seen).toEqual(['reveal-player', 'reveal-opponent', 'comparison', 'feedback']);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('URT.2 — reduced motion jumps to feedback and completes after 500 ms', () => {
    document.documentElement.setAttribute('data-reduce-motion', 'true');
    const seen: string[] = [];
    const onComplete = vi.fn();
    renderHook(() => useRevealTimeline((phase) => seen.push(phase), onComplete));

    expect(seen).toEqual(['feedback']);
    expect(onComplete).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('URT.3 — a preference that turns on mid-sequence replaces the rest of the show', () => {
    const seen: string[] = [];
    const onComplete = vi.fn();
    const { rerender } = renderHook(() =>
      useRevealTimeline((phase) => seen.push(phase), onComplete),
    );

    act(() => {
      vi.advanceTimersByTime(2_000);
    });

    // Switch to reduced motion mid-sequence — the hook's MutationObserver
    // on `data-reduce-motion` fires the store change, triggering a re-render.
    document.documentElement.setAttribute('data-reduce-motion', 'true');
    rerender();

    expect(seen.at(-1)).toBe('feedback');

    act(() => {
      vi.advanceTimersByTime(500);
    });
    // Exactly once: the original chain was cleared when the preference changed.
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('URT.4 — unmounting mid-sequence cancels the remaining steps', () => {
    const onComplete = vi.fn();
    const { unmount } = renderHook(() => useRevealTimeline(vi.fn(), onComplete));

    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(onComplete).not.toHaveBeenCalled();
  });
});
