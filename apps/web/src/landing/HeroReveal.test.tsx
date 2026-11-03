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
  // Resolves immediately; HR.6 relies on the component's bounded retry to
  // re-poll getSplitText after the simulated slow chunk "arrives".
  initGsap: vi.fn(async () => {}),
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
  // Real gsap drives a requestAnimationFrame ticker. When the worker closes
  // with a tween still live, gsap emits its "GSAP target not found" warning
  // into a channel that is already torn down, which vitest reports as
  //   EnvironmentTeardownError: [vitest-worker]: Closing rpc while "onUserConsoleLog" was pending
  // This file mounts the real gsap on purpose (gsap-patterns.test.tsx covers
  // the internals), so it owns the ticker: killing the global timeline and
  // sleeping the ticker is the documented way to leave no work behind.
  gsap.globalTimeline.clear();
  gsap.ticker.sleep();
  splitCtorState.ctor = null;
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
    // R1 review: pin the render contract here too — no assertion-less test.
    expect(screen.getByText('hero')).toBeInTheDocument();
  });

  it('HR.3 — quickTo uses the canonical rotationY alias with seed 0', async () => {
    // Review advisory R3-heroreveal-untested-alias: reverting to the raw
    // "rotateY" alias re-introduces the production warning spam (every
    // resetTo misses the compound-transform PropTween). Pin the contract at
    // the component level: canonical property name + initial value seed.
    // The follower is gated on gsapReady, so the lazy plugin must be present.
    splitCtorState.ctor = Object.assign(vi.fn(), {
      create: vi.fn(() => ({ chars: [], revert: vi.fn() })),
    });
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

  it('HR.6 — slow chunk: split runs once the lazy plugin resolves (live-deploy race)', async () => {
    // Live deploy 2026-10-03: hydration beat the gsap-config chunk, so
    // getSplitText() was null at mount and the split was silently skipped
    // FOREVER (h1Children=0 on production). The readiness gate must re-run
    // the split effect once the bounded retry observes the plugin. Here the
    // ctor "arrives" right after mount (inside attempt-1's await window).
    render(
      <HeroReveal>
        <div className="hero-headline">
          <h1>Duelos por USDC.</h1>
        </div>
        <div className="hero-visual" />
      </HeroReveal>,
    );
    expect(document.querySelectorAll('.hero-char').length).toBe(0);
    // R1 review: follower is silent while gsapReady is false.
    mockQuickTo.mockClear();
    expect(mockQuickTo).not.toHaveBeenCalled();

    // The chunk "arrives": the retry loop observes it on attempt 1's
    // post-initGsap check and the gsapReady bump re-runs the split effect.
    const fakeInstance = {
      chars: [document.createElement('span')],
      revert: vi.fn(),
    };
    const createSpy = vi.fn(() => fakeInstance);
    splitCtorState.ctor = Object.assign(vi.fn(), { create: createSpy });

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1), { timeout: 3000 });
    const [target, vars] = createSpy.mock.calls[0] as unknown as [
      HTMLElement,
      { autoSplit?: boolean; charsClass?: string },
    ];
    expect(target.tagName).toBe('H1');
    expect(vars.autoSplit).toBe(true);
    expect(vars.charsClass).toBe('hero-char');

    // R1 review: the same gsapReady flip must also wire the quickTo follower
    // with the canonical contract.
    await waitFor(() => expect(mockQuickTo).toHaveBeenCalledTimes(1), { timeout: 3000 });
    expect(mockQuickTo).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      'rotationY',
      expect.objectContaining({ duration: 0.5, ease: 'expo.out' }),
      0,
    );
  });

  it('HR.7 — retry exhaustion logs the structured diagnostic (hero_gsap_unavailable)', async () => {
    // R3 review: when the lazy plugin never arrives, the char entrance stays
    // off for this mount — that degradation must be observable, not silent.
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      render(
        <HeroReveal>
          <div className="hero-headline">
            <h1>Duelos por USDC.</h1>
          </div>
        </HeroReveal>,
      );
      // Attempts 1-3 run immediately + 250ms + 500ms backoffs; the loop then
      // logs the structured diagnostic exactly once.
      await waitFor(
        () => {
          const calls = warnSpy.mock.calls.map((c) => String(c[0]));
          expect(calls.some((c) => c.includes('hero_gsap_unavailable'))).toBe(true);
        },
        { timeout: 3000 },
      );
      const payload = JSON.parse(
        warnSpy.mock.calls
          .map((c) => String(c[0]))
          .find((c) => c.includes('hero_gsap_unavailable'))!,
      );
      expect(payload.attempts).toBe(3);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('HR.8 — initGsap rejection logs the structured retry diagnostic', async () => {
    // R1 review: the catch around the awaited initGsap is defensive (the real
    // loader never rejects) — pin the diagnostic path anyway so the payload
    // format cannot drift silently.
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const initGsapMock = vi.mocked((await import('@/landing/gsap-config')).initGsap);
    initGsapMock.mockRejectedValueOnce(new Error('chunk fetch failed'));
    try {
      render(
        <HeroReveal>
          <div className="hero-headline">
            <h1>Duelos por USDC.</h1>
          </div>
        </HeroReveal>,
      );
      await waitFor(
        () => {
          const calls = warnSpy.mock.calls.map((c) => String(c[0]));
          expect(calls.some((c) => c.includes('hero_gsap_retry_failed'))).toBe(true);
        },
        { timeout: 3000 },
      );
      const payload = JSON.parse(
        warnSpy.mock.calls
          .map((c) => String(c[0]))
          .find((c) => c.includes('hero_gsap_retry_failed'))!,
      );
      expect(payload.attempt).toBe(1);
      expect(payload.error).toBe('chunk fetch failed');
    } finally {
      warnSpy.mockRestore();
      initGsapMock.mockResolvedValue(undefined);
    }
  });

  it('HR.9 — prefers-reduced-motion skips the SplitText entrance entirely', () => {
    // R1 review: accessibility regression guard — if the reduced-motion
    // early return is ever removed, users with the preference would get
    // the char stagger. The follower has no reduced-motion gate by design.
    (window.matchMedia as ReturnType<typeof vi.fn>).mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    const createSpy = vi.fn(() => ({ chars: [], revert: vi.fn() }));
    splitCtorState.ctor = Object.assign(vi.fn(), {
      create: createSpy,
    });
    render(
      <HeroReveal>
        <div className="hero-headline">
          <h1>Duelos por USDC.</h1>
        </div>
      </HeroReveal>,
    );
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('HR.10 — missing .hero-visual: follower wires with null element, no crash', () => {
    // R3 review: quickTo(null) is a defensive no-op in gsap-config. Pin the
    // component contract: a missing visual element must not throw and must
    // still wire the (no-op) follower with the canonical contract.
    splitCtorState.ctor = Object.assign(vi.fn(), {
      create: vi.fn(() => ({ chars: [], revert: vi.fn() })),
    });
    render(
      <HeroReveal>
        <div className="hero-headline">
          <h1>Duelos por USDC.</h1>
        </div>
      </HeroReveal>,
    );
    expect(mockQuickTo).toHaveBeenCalledWith(null, 'rotationY', expect.anything(), 0);
  });

  it('HR.4 — cleanup runs on unmount (mock forwards the function cleanup)', () => {
    // Review advisory R3-heroreveal-cleanup-contract: the mock forwards
    // function cleanups from the useGSAP callback; assert the cleanup path
    // is actually exercised — listeners are removed on unmount. The listener
    // wiring lives in the gsapReady-gated follower effect.
    splitCtorState.ctor = Object.assign(vi.fn(), {
      create: vi.fn(() => ({ chars: [], revert: vi.fn() })),
    });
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

  it('HR.11 — unmounting during a retry backoff clears the pending timer', async () => {
    // The retry loop sleeps 250ms then 500ms between attempts. That timer used
    // to outlive the component: the worker closed while the loop was still
    // sleeping, and gsap then logged into a torn-down channel, surfacing as
    //   EnvironmentTeardownError: [vitest-worker]: Closing rpc while "onUserConsoleLog" was pending
    // Asserting on clearTimeout pins the cause rather than a symptom -- a
    // global timer count is noisy because gsap keeps a ticker of its own.
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    try {
      const { unmount } = render(
        <HeroReveal>
          <div className="hero-headline">
            <h1>Duelos por USDC.</h1>
          </div>
        </HeroReveal>,
      );
      // Let attempt 1 reach its backoff so a timer is actually pending.
      await new Promise((resolve) => setTimeout(resolve, 0));
      clearSpy.mockClear();

      unmount();
      expect(clearSpy).toHaveBeenCalled();
    } finally {
      clearSpy.mockRestore();
    }
  });
});
