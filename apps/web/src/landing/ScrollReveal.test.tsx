/**
 * ScrollReveal tests — two-mode GSAP wrapper:
 *   - single mode (no staggerSelector): animate the container itself
 *   - stagger mode (staggerSelector set): batch-animate matching children
 *
 * Both modes are gated by useGSAP and use gsap.fromTo, so we mock both and
 * assert the right code path runs based on props.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const { gsapHookSpy, fromToSpy, toArraySpy } = vi.hoisted(() => {
  return {
    gsapHookSpy: vi.fn(),
    fromToSpy: vi.fn(),
    toArraySpy: vi.fn(),
  };
});

// Defer the callback to a post-mount effect so containerRef.current is populated.
// Real @gsap/react uses useGSAP under the hood with useLayoutEffect; useEffect
// is sufficient for our assertions (we never read measurements).
vi.mock('@gsap/react', async () => {
  const React = await vi.importActual<typeof import('react')>('react');
  return {
    useGSAP: (fn: () => void) => {
      React.useEffect(() => {
        gsapHookSpy(fn);
        fn();
      }, []);
    },
  };
});
vi.mock('gsap', () => ({
  default: {
    registerPlugin: vi.fn(),
    fromTo: fromToSpy,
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
import { ScrollReveal } from '@/landing/ScrollReveal';

describe('ScrollReveal — render contract', () => {
  it('SR.1 — renders children inside container div', () => {
    render(
      <ScrollReveal>
        <p data-testid="reveal-child">content</p>
      </ScrollReveal>,
    );
    expect(screen.getByTestId('reveal-child')).toBeInTheDocument();
  });

  it('SR.2 — applies className passthrough on outer container', () => {
    const { container } = render(<ScrollReveal className="reveal-extra">x</ScrollReveal>);
    expect(container.firstElementChild).toHaveClass('reveal-extra');
  });
});

describe('ScrollReveal — single mode (no staggerSelector)', () => {
  it('SR.3 — calls gsap.fromTo on container with y:24 → y:0', () => {
    fromToSpy.mockClear();
    render(<ScrollReveal>single</ScrollReveal>);
    expect(fromToSpy).toHaveBeenCalledTimes(1);
    const [, fromVars, toVars] = fromToSpy.mock.calls[0];
    expect(fromVars).toEqual({ y: 24, autoAlpha: 0 });
    expect(toVars).toMatchObject({ y: 0, autoAlpha: 1, duration: 0.8 });
  });
});

describe('ScrollReveal — stagger mode (staggerSelector set)', () => {
  it('SR.4 — when toArray returns 0 elements, no fromTo fires', () => {
    fromToSpy.mockClear();
    toArraySpy.mockReturnValue([]);
    render(<ScrollReveal staggerSelector=".child">stagger</ScrollReveal>);
    expect(fromToSpy).not.toHaveBeenCalled();
  });

  it('SR.5 — when toArray returns elements, gsap.fromTo runs with y:30 → y:0', () => {
    fromToSpy.mockClear();
    toArraySpy.mockReturnValue([document.createElement('span')]);
    render(
      <ScrollReveal staggerSelector=".child" stagger={0.25}>
        stagger
      </ScrollReveal>,
    );
    expect(fromToSpy).toHaveBeenCalledTimes(1);
    const [, fromVars, toVars] = fromToSpy.mock.calls[0];
    expect(fromVars).toEqual({ y: 30, autoAlpha: 0 });
    expect(toVars).toMatchObject({ y: 0, autoAlpha: 1, stagger: 0.25 });
  });
});
