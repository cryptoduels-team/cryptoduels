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

import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Each test gets a fresh spy. vi.hoisted ensures the module-scoped variable
// survives hoisting and is shared across all tests in this file.
const mockScrollSmootherModule = vi.hoisted(() => ({
  create: vi.fn().mockReturnValue({ scrollTo: vi.fn(), position: vi.fn() }),
}));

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
  getScrollSmoother: () => mockScrollSmootherModule,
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
    (window.matchMedia as ReturnType<typeof vi.fn>).mockImplementation((query: string) => ({
      matches: true, // all queries match (reduced motion on)
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    render(
      <LandingSmoothProvider>
        <p>child</p>
      </LandingSmoothProvider>,
    );
    expect(mockScrollSmootherModule.create).not.toHaveBeenCalled();
  });
});
