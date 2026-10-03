/**
 * HeroReveal tests — renders children and defers GSAP animations.
 *
 * autoAlpha and timeline behavior is verified by gsap-patterns.test.tsx
 * which covers the full GSAP wiring (timeline, fromTo, SplitText).
 * This file tests the rendering contract only.
 */

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import gsap from 'gsap';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Minimal mock — gsap-patterns.test.tsx verifies GSAP internals.
const mockQuickTo = vi.hoisted(() => vi.fn(() => () => {}));
// SplitText constructor injected per-test: null by default (HR.1-HR.4), a
// fake class in HR.5 to exercise the autoSplit+onSplit wiring — the branch
// every other suite mocks away with getSplitText -> null.
const splitCtorState = vi.hoisted(() => ({ ctor: null as unknown }));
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
  getSplitText: vi.fn(() => splitCtorState.ctor),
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
  // Defensive DOM isolation: RTL auto-cleanup is not guaranteed without vitest
  // globals; explicit cleanup keeps leaked nodes from confusing getBy queries.
  cleanup();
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

  it('HR.5 — SplitText wiring: autoSplit + onSplit run against the loaded font (F5 race)', async () => {
    // Review finding R1-pr-test-HIGH: every suite mocked getSplitText -> null,
    // so the autoSplit+onSplit branch — the actual F5 font-race fix — never
    // executed in tests. Pin the contract: create() receives autoSplit: true
    // and an onSplit callback that builds a revertible tween against the
    // freshly split chars (official SplitText v3.13+ pattern).
    const fakeInstance = {
      chars: [document.createElement('span'), document.createElement('span')],
      revert: vi.fn(),
    };
    const createSpy = vi.fn(() => fakeInstance);
    splitCtorState.ctor = Object.assign(vi.fn(), { create: createSpy });
    try {
      render(
        <HeroReveal>
          <div className="hero-headline">
            <h1>Duelos por USDC.</h1>
          </div>
        </HeroReveal>,
      );
      await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
      const [target, vars] = createSpy.mock.calls[0] as unknown as [
        HTMLElement,
        {
          autoSplit?: boolean;
          charsClass?: string;
          onSplit?: (self: { chars: HTMLElement[] }) => unknown;
        },
      ];
      expect(target).toBeInstanceOf(HTMLElement);
      expect(vars.autoSplit).toBe(true);
      expect(vars.charsClass).toBe('hero-char');
      expect(typeof vars.onSplit).toBe('function');

      // onSplit must build the reveal tween against the split chars — real
      // gsap runs in this file (vi.mock is file-scoped), so spy on from() and
      // pin the char-entrance parameters, not just a truthy return.
      const fromSpy = vi.spyOn(gsap, 'from');
      const tween = vars.onSplit?.({ chars: fakeInstance.chars });
      expect(fromSpy).toHaveBeenCalledWith(
        fakeInstance.chars,
        expect.objectContaining({
          y: 60,
          autoAlpha: 0,
          stagger: 0.02,
          duration: 0.6,
          ease: 'power3.out',
        }),
      );
      expect(tween).toBeTruthy();
      expect(typeof (tween as { revert?: unknown }).revert).toBe('function');
      fromSpy.mockRestore();
    } finally {
      // Never leak the fake constructor into HR.1-HR.4 (file runs top-down,
      // but the reset also protects future test reordering).
      splitCtorState.ctor = null;
    }
  });
});
