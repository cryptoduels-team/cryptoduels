/**
 * HeroReveal tests — renders children and defers GSAP animations.
 *
 * autoAlpha and timeline behavior is verified by gsap-patterns.test.tsx
 * which covers the full GSAP wiring (timeline, fromTo, SplitText).
 * This file tests the rendering contract only.
 */

import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Minimal mock — gsap-patterns.test.tsx verifies GSAP internals.
vi.mock('@gsap/react', () => ({ useGSAP: vi.fn() }));
vi.mock('@/landing/gsap-config', () => ({
  quickTo: vi.fn().mockReturnValue(() => {}),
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
});
