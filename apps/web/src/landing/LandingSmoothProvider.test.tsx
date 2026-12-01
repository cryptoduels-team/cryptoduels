/**
 * LandingSmoothProvider tests — ScrollSmoother wrapper that enables smooth
 * scroll on the landing page.
 *
 * Covers:
 * - Renders children inside smooth-wrapper/Content divs
 * - Skips smoother under prefers-reduced-motion
 * - smoothTouch: false on all devices
 * - CLS prevention: init deferred to rAF after paint
 */

import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Each test gets a fresh spy. vi.hoisted ensures the module-scoped variable
// survives hoisting and is shared across all tests in this file.
const mockScrollSmootherModule = vi.hoisted(() => {
  const revert = vi.fn();
  return {
    create: vi.fn().mockImplementation(() => ({
      scrollTo: vi.fn(),
      position: vi.fn(),
      revert,
    })),
    // Exposed so beforeEach can clear the shared instance spy.
    revert,
  };
});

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

// Mock requestAnimationFrame so rAF-based init is synchronous in tests.
const rafMock = vi.fn((cb: () => void) => {
  cb();
  return 0;
});
vi.stubGlobal('requestAnimationFrame', rafMock);
vi.stubGlobal('cancelAnimationFrame', vi.fn());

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
    mockScrollSmootherModule.revert.mockClear();
    mockInitGsap.mockClear();
    mockInitGsap.mockImplementation(() => Promise.resolve());
    rafMock.mockClear();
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
        smooth: 0.65,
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
    // When the plugin chunk resolves late, the retry loop in the init
    // effect sets the smoother value, which triggers the rAF effect below.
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
    // A failed first load must not leave the session permanently smoothless.
    // The provider retries initGsap (bounded loop) instead of waiting for a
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

  it('LS.7 — reverts the smoother on unmount (no leak of its rAF loop/transform)', () => {
    // The cleanup contract the header promises: on unmount the smoother is
    // reverted, so its internal rAF loop and the content transform do not
    // outlive the landing (R1 C1 — the previous cleanup only cancelled the
    // rAF frames and left the instance alive).
    const { unmount } = render(
      <LandingSmoothProvider>
        <p>child</p>
      </LandingSmoothProvider>,
    );
    expect(mockScrollSmootherModule.create).toHaveBeenCalledTimes(1);
    unmount();
    expect(mockScrollSmootherModule.revert).toHaveBeenCalledTimes(1);
  });

  it('LS.8 — a fast unmount before paint never creates the smoother (no orphan rAF)', () => {
    // Two rAFs defer creation; if the component unmounts in between, the
    // pending frames must be cancelled — create() must never fire (the
    // pre-fix code only cancelled raf1, so the inner rAF could still run
    // create() after unmount).
    const pending: Array<{ id: number; cb: () => void }> = [];
    let nextId = 1;
    const deferredRaf = vi.fn((cb: () => void) => {
      pending.push({ id: nextId, cb });
      return nextId++;
    });
    vi.stubGlobal('requestAnimationFrame', deferredRaf);
    try {
      const { unmount } = render(
        <LandingSmoothProvider>
          <p>child</p>
        </LandingSmoothProvider>,
      );
      unmount();
      // Fire whatever frames escaped cancellation: none may reach create().
      for (const p of [...pending]) p.cb();
      expect(mockScrollSmootherModule.create).not.toHaveBeenCalled();
    } finally {
      vi.stubGlobal('requestAnimationFrame', rafMock);
    }
  });
});
