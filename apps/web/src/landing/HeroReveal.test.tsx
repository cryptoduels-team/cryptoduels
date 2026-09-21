/**
 * HeroReveal tests — GSAP wrapper that animates 6 hero classes (.hero-eyebrow,
 * .hero-headline, etc.) via a timeline. The test mocks @gsap/react.useGSAP and
 * gsap.timeline so the implementation runs without a real browser, then asserts
 * (a) children render unconditionally and (b) the GSAP timeline is wired with
 * the expected sequence of fromTo calls.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// Use vi.hoisted so the spies survive vi.mock's top-of-file hoisting.
const { useGSAPSpy, fromToSpy, timelineSpy } = vi.hoisted(() => {
  const fromToInner = vi.fn();
  // Force chainable return so the chained timeline.fromTo(...).fromTo(...) works.
  fromToInner.mockReturnValue({ fromTo: fromToInner });

  return {
    useGSAPSpy: vi.fn((fn: () => void) => {
      // Eager-invoke the callback as GSAP would, so the timeline assertion fires.
      fn();
    }),
    fromToSpy: fromToInner,
    timelineSpy: vi.fn(() => ({ fromTo: fromToInner })),
  };
});

vi.mock('@gsap/react', () => ({ useGSAP: useGSAPSpy }));
vi.mock('gsap', () => ({
  default: {
    registerPlugin: vi.fn(),
    timeline: timelineSpy,
    config: vi.fn(),
  },
}));

// Mock gsap-config so quickTo returns a no-op in tests.
vi.mock('@/landing/gsap-config', () => ({
  quickTo: vi.fn().mockReturnValue(() => {}),
}));

// Mock window.matchMedia for prefers-reduced-motion check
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

describe('HeroReveal', () => {
  it('HR.1 — renders children unconditionally', () => {
    render(
      <HeroReveal>
        <p data-testid="hero-child">child copy</p>
      </HeroReveal>,
    );
    expect(screen.getByTestId('hero-child')).toBeInTheDocument();
  });

  it('HR.2 — invokes useGSAP and creates a timeline with 6 fromTo segments', () => {
    useGSAPSpy.mockClear();
    timelineSpy.mockClear();
    fromToSpy.mockClear();

    render(
      <HeroReveal>
        <span>hero</span>
      </HeroReveal>,
    );

    expect(useGSAPSpy).toHaveBeenCalledTimes(1);
    expect(timelineSpy).toHaveBeenCalledTimes(1);
    // 6 fromTo: eyebrow, headline, subheadline, ctas, trust, visual
    expect(fromToSpy).toHaveBeenCalledTimes(6);
  });

  it('HR.3 — first fromTo targets ".hero-eyebrow"', () => {
    useGSAPSpy.mockClear();
    fromToSpy.mockClear();
    render(<HeroReveal>child</HeroReveal>);
    expect(fromToSpy.mock.calls[0][0]).toBe('.hero-eyebrow');
  });
});
