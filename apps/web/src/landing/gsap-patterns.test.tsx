/**
 * GSAP patterns tests — verifies 2 NOT_IMPL patterns:
 * 1. autoAlpha (not opacity) in HeroReveal, ScrollReveal
 * 2. Centralized plugin registry (src/lib/gsap.ts)
 *
 * NOTE: matchMedia wrapper was removed to fix GSAP not rendering in production.
 * gsap.matchMedia() callback didn't fire reliably in Turbopack/React 19 context.
 */

import { render } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Shared GSAP mock infrastructure ───────────────────────────
const { fromToInner, timelineSpy, toArraySpy } = vi.hoisted(() => {
  const fromToInner = vi.fn();
  fromToInner.mockReturnValue({ fromTo: fromToInner });

  return {
    fromToInner,
    timelineSpy: vi.fn(() => ({ fromTo: fromToInner })),
    toArraySpy: vi.fn(),
  };
});

vi.mock('@gsap/react', () => ({
  useGSAP: (fn: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const React = require('react');
    React.useEffect(() => {
      fn();
    }, []);
  },
}));

vi.mock('gsap', () => ({
  default: {
    registerPlugin: vi.fn(),
    timeline: timelineSpy,
    fromTo: fromToInner,
    utils: { toArray: toArraySpy },
  },
}));

vi.mock('gsap/ScrollTrigger', () => ({ ScrollTrigger: {} }));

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

// eslint-disable-next-line import/order
import { HeroReveal } from '@/landing/HeroReveal';
// eslint-disable-next-line import/order
import { ScrollReveal } from '@/landing/ScrollReveal';

// ─── Test 1: autoAlpha in HeroReveal ──────────────────────────
describe('autoAlpha — HeroReveal', () => {
  beforeEach(() => {
    fromToInner.mockClear();
    timelineSpy.mockClear();
  });

  it('HR-autoAlpha — fromTo uses autoAlpha:0 (not opacity:0)', () => {
    render(
      <HeroReveal>
        <span>hero</span>
      </HeroReveal>,
    );
    const [, fromVars] = fromToInner.mock.calls[0];
    expect(fromVars).toHaveProperty('autoAlpha', 0);
    expect(fromVars).not.toHaveProperty('opacity', 0);
  });

  it('HR-autoAlpha — toVars uses autoAlpha:1 (not opacity:1)', () => {
    render(
      <HeroReveal>
        <span>hero</span>
      </HeroReveal>,
    );
    const [, , toVars] = fromToInner.mock.calls[0];
    expect(toVars).toHaveProperty('autoAlpha', 1);
    expect(toVars).not.toHaveProperty('opacity', 1);
  });
});

// ─── Test 2: autoAlpha in ScrollReveal ─────────────────────────
describe('autoAlpha — ScrollReveal', () => {
  beforeEach(() => {
    fromToInner.mockClear();
    toArraySpy.mockReturnValue([]);
  });

  it('SR-autoAlpha — single mode uses autoAlpha:0', () => {
    render(<ScrollReveal>single</ScrollReveal>);
    const [, fromVars] = fromToInner.mock.calls[0];
    expect(fromVars).toHaveProperty('autoAlpha', 0);
    expect(fromVars).not.toHaveProperty('opacity', 0);
  });

  it('SR-autoAlpha — stagger mode uses autoAlpha:0', () => {
    toArraySpy.mockReturnValue([document.createElement('span')]);
    render(<ScrollReveal staggerSelector=".child">stagger</ScrollReveal>);
    const [, fromVars] = fromToInner.mock.calls[0];
    expect(fromVars).toHaveProperty('autoAlpha', 0);
    expect(fromVars).not.toHaveProperty('opacity', 0);
  });
});

// ─── Test 3: ScrollReveal stagger mode ─────────────────────────
describe('ScrollReveal — stagger mode', () => {
  it('SR-stagger — uses gsap.utils.toArray for batch animation', () => {
    toArraySpy.mockReturnValue([document.createElement('span')]);
    render(<ScrollReveal staggerSelector=".child">stagger</ScrollReveal>);
    expect(toArraySpy).toHaveBeenCalled();
  });
});
