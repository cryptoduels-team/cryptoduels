import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { easeInOutCubic, smoothScrollToTop } from '@/shared/lib/smooth-scroll';

describe('easeInOutCubic', () => {
  it('returns 0 at t=0 and 1 at t=1', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
  });

  it('returns 0.5 at t=0.5 (symmetric midpoint)', () => {
    expect(easeInOutCubic(0.5)).toBe(0.5);
  });

  it('is monotonically increasing across [0, 1]', () => {
    let prev = easeInOutCubic(0);
    for (let t = 0.05; t <= 1; t += 0.05) {
      const current = easeInOutCubic(t);
      expect(current).toBeGreaterThan(prev);
      prev = current;
    }
  });

  it('produces slow-start curve (t<0.5 → t^3 region)', () => {
    expect(easeInOutCubic(0.25)).toBeCloseTo(4 * 0.25 ** 3, 6);
  });
});

describe('smoothScrollToTop', () => {
  let scrollToSpy: ReturnType<typeof vi.spyOn>;
  let rafSpy: ReturnType<typeof vi.spyOn>;
  let perfNowSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 1000, writable: true });
    scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    rafSpy = vi.spyOn(window, 'requestAnimationFrame');
    perfNowSpy = vi.spyOn(performance, 'now');
  });

  afterEach(() => {
    scrollToSpy.mockRestore();
    rafSpy.mockRestore();
    perfNowSpy.mockRestore();
  });

  it('no-ops when already at top (scrollY === 0)', () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0, writable: true });
    smoothScrollToTop();
    expect(rafSpy).not.toHaveBeenCalled();
    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it('schedules first animation frame when scrolled', () => {
    smoothScrollToTop();
    expect(rafSpy).toHaveBeenCalledTimes(1);
  });

  it('reaches scrollTo(0, 0) when progress hits 1.0', () => {
    perfNowSpy.mockReturnValueOnce(0);
    let frameCallback: FrameRequestCallback | null = null;
    rafSpy.mockImplementation(((cb: FrameRequestCallback) => {
      frameCallback = cb;
      return 1;
    }) as typeof requestAnimationFrame);

    smoothScrollToTop(600);
    expect(frameCallback).not.toBeNull();
    // Simulate a frame at t=600ms (progress = 1.0, ease(1.0) = 1, scrollY → 0)
    (frameCallback as FrameRequestCallback | null)?.(600);

    expect(scrollToSpy).toHaveBeenLastCalledWith(0, 0);
  });

  it('keeps scheduling RAFs while progress < 1', () => {
    perfNowSpy.mockReturnValueOnce(0);
    let frameCallback: FrameRequestCallback | null = null;
    let rafCount = 0;
    rafSpy.mockImplementation(((cb: FrameRequestCallback) => {
      rafCount += 1;
      frameCallback = cb;
      return rafCount;
    }) as typeof requestAnimationFrame);

    smoothScrollToTop(600);
    expect(rafCount).toBe(1);
    // First frame at t=300ms (progress = 0.5)
    (frameCallback as FrameRequestCallback | null)?.(300);
    expect(rafCount).toBe(2);
  });
});
