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
const { useGSAPSpy, fromToSpy, timelineSpy, matchMediaSpy } = vi.hoisted(() => {
  const fromToInner = vi.fn();
  // Force chainable return so the chained timeline.fromTo(...).fromTo(...) works.
  fromToInner.mockReturnValue({ fromTo: fromToInner });

  const mmAdd = vi.fn((_conditions: unknown, cb: (ctx: { conditions?: Record<string, boolean> }) => void) => {
    // Eager-invoke the callback so animations execute during render
    cb({ conditions: { isDesktop: true, reduceMotion: false } });
  });

  return {
    useGSAPSpy: vi.fn((fn: () => void) => {
      // Eager-invoke the callback as GSAP would, so the timeline assertion fires.
      fn();
    }),
    fromToSpy: fromToInner,
    timelineSpy: vi.fn(() => ({ fromTo: fromToInner })),
    matchMediaSpy: vi.fn(() => ({ add: mmAdd, revert: vi.fn() })),
  };
});

vi.mock('@gsap/react', () => ({ useGSAP: useGSAPSpy }));
vi.mock('gsap', () => ({
  default: {
    registerPlugin: vi.fn(),
    timeline: timelineSpy,
    matchMedia: matchMediaSpy,
  },
}));

// eslint-disable-next-line import/order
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
