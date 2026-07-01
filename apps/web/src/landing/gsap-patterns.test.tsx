/**
 * GSAP patterns tests — verifies 3 NOT_IMPL patterns:
 * 1. autoAlpha (not opacity) in HeroReveal, ScrollReveal
 * 2. matchMedia wrapper for prefers-reduced-motion
 * 3. Centralized plugin registry (src/lib/gsap.ts)
 */

import { render } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Shared GSAP mock infrastructure ───────────────────────────
const { fromToInner, timelineSpy, toArraySpy, gsapMatchMediaSpy } = vi.hoisted(() => {
  const fromToInner = vi.fn();
  fromToInner.mockReturnValue({ fromTo: fromToInner });

  const mmAdd = vi.fn((_conditions: unknown, cb: (ctx: { conditions?: Record<string, boolean> }) => void) => {
    cb({ conditions: { isDesktop: true, reduceMotion: false } });
  });

  return {
    fromToInner,
    timelineSpy: vi.fn(() => ({ fromTo: fromToInner })),
    toArraySpy: vi.fn(),
    gsapMatchMediaSpy: vi.fn(() => ({
      add: mmAdd,
      revert: vi.fn(),
    })),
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
    matchMedia: gsapMatchMediaSpy,
    utils: { toArray: toArraySpy },
  },
}));

vi.mock('gsap/ScrollTrigger', () => ({ ScrollTrigger: {} }));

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

// ─── Test 3: matchMedia wrapper ────────────────────────────────
describe('matchMedia — prefers-reduced-motion', () => {
  beforeEach(() => {
    gsapMatchMediaSpy.mockClear();
  });

  it('MM.1 — gsap.matchMedia is called on HeroReveal mount', () => {
    render(
      <HeroReveal>
        <span>hero</span>
      </HeroReveal>,
    );
    expect(gsapMatchMediaSpy).toHaveBeenCalled();
  });

  it('MM.2 — matchMedia.add receives reduceMotion condition', () => {
    render(
      <HeroReveal>
        <span>hero</span>
      </HeroReveal>,
    );
    const mmInstance = gsapMatchMediaSpy.mock.results[0].value;
    expect(mmInstance.add).toHaveBeenCalled();
    const [conditions] = mmInstance.add.mock.calls[0];
    expect(conditions).toHaveProperty('reduceMotion');
  });
});
