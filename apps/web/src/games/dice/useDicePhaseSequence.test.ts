/**
 * PR-9: Tests for useDicePhaseSequence — pure timing machine extracted
 * from DiceAnimation. Drives the visual choreography of a dice duel.
 *
 * Two timelines are validated:
 *   - tie=false: suspense → rolling → reveal → feedback → onComplete
 *   - tie=true:  suspense → rolling → tied-reveal → tie-text → reroll-tumble
 *                → reroll-reveal → feedback → onComplete
 *
 * Plus the reduced-motion escape (forceSkip): jump straight to 'feedback' and
 * fire onComplete after 500ms.
 *
 * Mount/unmount lifetime is asserted because the original implementation chained
 * setTimeout with a closure-mutable `elapsed` counter — easy to leak if the
 * cleanup is wrong.
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDicePhaseSequence } from './useDicePhaseSequence';

describe('useDicePhaseSequence', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('non-tie timeline', () => {
    it('starts in "suspense" phase', () => {
      const onComplete = vi.fn();
      const { result } = renderHook(() =>
        useDicePhaseSequence({ isTie: false, forceSkip: false, onComplete }),
      );

      expect(result.current).toBe('suspense');
      expect(onComplete).not.toHaveBeenCalled();
    });

    it('transitions through rolling → reveal → feedback at the documented timings', () => {
      const onComplete = vi.fn();
      const { result } = renderHook(() =>
        useDicePhaseSequence({ isTie: false, forceSkip: false, onComplete }),
      );

      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(result.current).toBe('rolling');

      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(result.current).toBe('reveal');

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(result.current).toBe('feedback');

      expect(onComplete).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(800);
      });
      expect(onComplete).toHaveBeenCalledTimes(1);
    });
  });

  describe('tie timeline', () => {
    it('runs the full re-roll choreography ending in onComplete', () => {
      const onComplete = vi.fn();
      const { result } = renderHook(() =>
        useDicePhaseSequence({ isTie: true, forceSkip: false, onComplete }),
      );

      expect(result.current).toBe('suspense');

      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(result.current).toBe('rolling');

      act(() => {
        vi.advanceTimersByTime(1500);
      });
      expect(result.current).toBe('tied-reveal');

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(result.current).toBe('tie-text');

      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(result.current).toBe('reroll-tumble');

      act(() => {
        vi.advanceTimersByTime(1500);
      });
      expect(result.current).toBe('reroll-reveal');

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(result.current).toBe('feedback');

      expect(onComplete).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(800);
      });
      expect(onComplete).toHaveBeenCalledTimes(1);
    });
  });

  describe('reduced motion (forceSkip)', () => {
    it('jumps to "feedback" immediately and fires onComplete after 500ms', () => {
      const onComplete = vi.fn();
      const { result } = renderHook(() =>
        useDicePhaseSequence({ isTie: false, forceSkip: true, onComplete }),
      );

      expect(result.current).toBe('feedback');
      expect(onComplete).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(onComplete).toHaveBeenCalledTimes(1);
    });

    it('respects forceSkip regardless of tie value', () => {
      const onComplete = vi.fn();
      const { result } = renderHook(() =>
        useDicePhaseSequence({ isTie: true, forceSkip: true, onComplete }),
      );

      expect(result.current).toBe('feedback');

      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(onComplete).toHaveBeenCalledTimes(1);
    });
  });

  describe('callback stability (onComplete via ref)', () => {
    it('fires the LATEST onComplete reference, not the one captured at mount', () => {
      const firstCb = vi.fn();
      const secondCb = vi.fn();

      const { rerender } = renderHook(
        ({ onComplete }) => useDicePhaseSequence({ isTie: false, forceSkip: false, onComplete }),
        { initialProps: { onComplete: firstCb } },
      );

      // Move past 'rolling' but before 'feedback' / onComplete window.
      act(() => {
        vi.advanceTimersByTime(2000);
      });

      // Parent re-renders with a new callback identity (e.g. React Compiler
      // failed to memoize the upstream handler).
      rerender({ onComplete: secondCb });

      // Advance to onComplete firing.
      act(() => {
        vi.advanceTimersByTime(3800);
      });

      expect(firstCb).not.toHaveBeenCalled();
      expect(secondCb).toHaveBeenCalledTimes(1);
    });
  });

  describe('lifetime safety', () => {
    it('unmount cancels every pending timer (no onComplete after unmount)', () => {
      const onComplete = vi.fn();
      const { unmount } = renderHook(() =>
        useDicePhaseSequence({ isTie: false, forceSkip: false, onComplete }),
      );

      act(() => {
        vi.advanceTimersByTime(1000);
      });

      unmount();

      act(() => {
        vi.advanceTimersByTime(60_000);
      });

      expect(onComplete).not.toHaveBeenCalled();
    });

    it('rapid mount/unmount cycles never invoke onComplete', () => {
      const onComplete = vi.fn();

      for (let i = 0; i < 10; i++) {
        const { unmount } = renderHook(() =>
          useDicePhaseSequence({ isTie: false, forceSkip: false, onComplete }),
        );
        unmount();
      }

      act(() => {
        vi.advanceTimersByTime(60_000);
      });

      expect(onComplete).not.toHaveBeenCalled();
    });
  });
});
