/**
 * LandingSmoothProvider tests — ScrollSmoother wrapper that enables smooth
 * scroll on the landing page.
 *
 * Covers:
 * - Renders children inside smooth-wrapper/Content divs
 * - Skips smoother under prefers-reduced-motion
 * - smoothTouch: false on all devices
 * - Plugin registration via the config module
 */

import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Each test gets a fresh spy. vi.hoisted ensures the module-scoped variable
// survives hoisting and is shared across all tests in this file.
const mockScrollSmootherModule = vi.hoisted(() => ({
  create: vi.fn().mockReturnValue({ scrollTo: vi.fn(), position: vi.fn() }),
}));

// Overridable per-test: null simulates the dynamic chunk not having resolved
// yet when useGSAP runs (first visit, cold cache) — the production crash.
const mockGetScrollSmoother = vi.hoisted(() => vi.fn((): unknown => null));

const mockInitGsap = vi.hoisted(() => vi.fn(() => Promise.resolve()));

// ─── Shared mocks ────────────────────────────────────────────────────

vi.mock('gsap', () => ({
  default: {
    registerPlugin: vi.fn(),
    config: vi.fn(),
  },
}));

vi.mock('@gsap/react', () => ({
  // Synchronous: useGSAP runs the callback immediately during render.
  useGSAP: vi.fn((fn: () => void) => fn()),
}));

vi.mock('gsap/ScrollTrigger', () => ({
  ScrollTrigger: {},
}));

vi.mock('@/landing/gsap-config', () => ({
  getSplitText: vi.fn(() => null),
  getScrollSmoother: mockGetScrollSmoother,
  initGsap: mockInitGsap,
  quickTo: vi.fn().mockReturnValue(() => {}),
}));

// Mock matchMedia — default: prefers-reduced-motion: NO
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

// Non-touch by default
Object.defineProperty(navigator, 'maxTouchPoints', {
  writable: true,
  value: 0,
});

// ─── Import after mocks ──────────────────────────────────────────────

import { LandingSmoothProvider } from '@/landing/LandingSmoothProvider';

// ─── Tests ───────────────────────────────────────────────────────────

describe('LandingSmoothProvider', () => {
  beforeEach(() => {
    mockScrollSmootherModule.create.mockClear();
    mockInitGsap.mockClear();
    mockInitGsap.mockImplementation(() => Promise.resolve());
    // Default: plugin chunk resolved (normal repeat-visit path).
    mockGetScrollSmoother.mockReturnValue(mockScrollSmootherModule);
  });

  it('LS.1 — renders children inside smooth-wrapper/Content divs', () => {
    render(
      <LandingSmoothProvider>
        <p data-testid="child">hero content</p>
      </LandingSmoothProvider>,
    );
    expect(screen.getByTestId('child')).toBeInTheDocument();
    expect(screen.getByTestId('child').closest('#smooth-wrapper')).toBeInTheDocument();
    expect(screen.getByTestId('child').closest('#smooth-content')).toBeInTheDocument();
  });

  it('LS.2 — calls ScrollSmoother.create with correct config', () => {
    render(
      <LandingSmoothProvider>
        <p>child</p>
      </LandingSmoothProvider>,
    );
    expect(mockScrollSmootherModule.create).toHaveBeenCalledTimes(1);
    expect(mockScrollSmootherModule.create).toHaveBeenCalledWith(
      expect.objectContaining({
        wrapper: '#smooth-wrapper',
        content: '#smooth-content',
        smooth: 1.2,
        smoothTouch: false,
      }),
    );
  });

  it('LS.3 — skips smoother when prefers-reduced-motion is active', () => {
    const matchMediaMock = window.matchMedia as unknown as ReturnType<typeof vi.fn>;
    const originalImpl = matchMediaMock.getMockImplementation();
    // Scope the reduced-motion override to this test: leaking it would make
    // later tests see prefersReduced=true and silently skip the smoother.
    matchMediaMock.mockImplementation((query: string) => ({
      matches: true, // all queries match (reduced motion on)
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    try {
      render(
        <LandingSmoothProvider>
          <p>child</p>
        </LandingSmoothProvider>,
      );
      expect(mockScrollSmootherModule.create).not.toHaveBeenCalled();
    } finally {
      if (originalImpl) matchMediaMock.mockImplementation(originalImpl);
    }
  });

  it('LS.4 — does not throw when the plugin chunk has not resolved yet (null)', () => {
    // Production crash 2026-10-02: on a cold first visit the dynamic import
    // of gsap/ScrollSmoother resolves AFTER useGSAP runs; getScrollSmoother()
    // returns null and the unguarded .create call took the whole landing
    // behind the global error boundary while SSR still answered 200.
    // Contract: the smoother is progressive enhancement — skip, never crash.
    mockGetScrollSmoother.mockReturnValue(null);

    expect(() =>
      render(
        <LandingSmoothProvider>
          <p data-testid="child">hero content</p>
        </LandingSmoothProvider>,
      ),
    ).not.toThrow();
    expect(screen.getByTestId('child')).toBeInTheDocument();
    expect(mockScrollSmootherModule.create).not.toHaveBeenCalled();
  });

  it('LS.5 — creates the smoother once the late chunk resolves (no permanent skip)', async () => {
    // Review advisory R3-skipnomount: a single-mount SPA session where the
    // first useGSAP run raced the chunk must still get smooth scrolling once
    // initGsap resolves — the late arrival re-runs the effect.
    //
    // The mocked plugin is a FUNCTION (like the real ScrollSmoother class):
    // useState's basicStateReducer treats a function dispatch as a functional
    // update and CALLS it with the previous state, so dispatching the raw
    // class crashed production with "Cannot set properties of undefined
    // (setting 'vars')" (constructor invoked without new). This reproduces
    // exactly that and pins the wrapped-dispatch fix.
    const fakeSmootherClass = function fakeSmootherCtor() {};
    Object.assign(fakeSmootherClass, {
      create: mockScrollSmootherModule.create,
    });
    mockGetScrollSmoother.mockReturnValue(null);
    mockInitGsap.mockImplementation(() => {
      mockGetScrollSmoother.mockReturnValue(fakeSmootherClass);
      return Promise.resolve();
    });

    render(
      <LandingSmoothProvider>
        <p>child</p>
      </LandingSmoothProvider>,
    );

    await waitFor(() => expect(mockScrollSmootherModule.create).toHaveBeenCalledTimes(1));
    expect(mockScrollSmootherModule.create).toHaveBeenCalledWith(
      expect.objectContaining({ smoothTouch: false }),
    );
  });

  it('LS.6 — retries initGsap on failure and smooth scrolling still arrives (user-visible retry)', async () => {
    // Review advisories R3-retrygap (WARNING) + R3-unmockedretry: a failed
    // first load must not leave the session permanently smoothless. The
    // provider retries initGsap (bounded loop) instead of waiting for a
    // remount — the user-visible path, not just the config-level contract.
    mockGetScrollSmoother.mockReturnValue(null);
    mockInitGsap.mockImplementation(() => {
      if (mockInitGsap.mock.calls.length >= 2) {
        const fakeSmootherClass = function fakeSmootherCtor() {};
        Object.assign(fakeSmootherClass, { create: mockScrollSmootherModule.create });
        mockGetScrollSmoother.mockReturnValue(fakeSmootherClass);
      }
      return Promise.resolve();
    });

    render(
      <LandingSmoothProvider>
        <p>child</p>
      </LandingSmoothProvider>,
    );

    await waitFor(() => expect(mockScrollSmootherModule.create).toHaveBeenCalledTimes(1), {
      timeout: 3000,
    });
    expect(mockInitGsap.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
