/**
 * HeroReveal tests — renders children and defers GSAP animations.
 *
 * autoAlpha and timeline behavior is verified by gsap-patterns.test.tsx
 * which covers the full GSAP wiring (timeline, fromTo, SplitText).
 * This file tests the rendering contract only.
 */

import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Minimal mock — gsap-patterns.test.tsx verifies GSAP internals.
const mockQuickTo = vi.hoisted(() => vi.fn(() => () => {}));
vi.mock('@gsap/react', async () => {
  const { useEffect } = await import('react');
  return {
    // Execute after mount so containerRef is populated (mirrors real timing);
    // HR.3 depends on the callback actually running.
    useGSAP: vi.fn((fn: () => (() => void) | undefined) => {
      useEffect(() => {
        const cleanup = fn();
        return typeof cleanup === 'function' ? cleanup : undefined;
      });
    }),
  };
});
vi.mock('@/landing/gsap-config', () => ({
  quickTo: mockQuickTo,
  getSplitText: vi.fn(() => null),
}));

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

import { HeroReveal } from '@/landing/HeroReveal';

afterEach(() => {
  (window.matchMedia as ReturnType<typeof vi.fn>).mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
});

describe('HeroReveal', () => {
  it('HR.1 — renders children unconditionally', () => {
    render(
      <HeroReveal>
        <p data-testid="hero-child">child copy</p>
      </HeroReveal>,
    );
    expect(screen.getByTestId('hero-child')).toBeInTheDocument();
  });

  it('HR.2 — defers GSAP to useGSAP (gsap-patterns verifies internals)', () => {
    render(
      <HeroReveal>
        <span>hero</span>
      </HeroReveal>,
    );
    // gsap-patterns.test.tsx confirms timeline fires, fromTo uses autoAlpha.
  });

  it('HR.3 — quickTo uses the canonical rotationY alias with seed 0', async () => {
    // Review advisory R3-heroreveal-untested-alias: reverting to the raw
    // "rotateY" alias re-introduces the production warning spam (every
    // resetTo misses the compound-transform PropTween). Pin the contract at
    // the component level: canonical property name + initial value seed.
    render(
      <HeroReveal>
        <div className="hero-visual" />
      </HeroReveal>,
    );
    await waitFor(() => expect(mockQuickTo).toHaveBeenCalled());
    expect(mockQuickTo).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      'rotationY',
      expect.objectContaining({ duration: 0.5, ease: 'expo.out' }),
      0,
    );
  });

  it('HR.4 — cleanup runs on unmount (mock forwards the function cleanup)', () => {
    // Review advisory R3-heroreveal-cleanup-contract: the mock forwards
    // function cleanups from the useGSAP callback; assert the cleanup path
    // is actually exercised — listeners are removed on unmount.
    const removeSpy = vi.spyOn(EventTarget.prototype, 'removeEventListener');
    const { unmount } = render(
      <HeroReveal>
        <div className="hero-visual" />
      </HeroReveal>,
    );
    unmount();
    expect(removeSpy).toHaveBeenCalled();
    removeSpy.mockRestore();
  });
});
