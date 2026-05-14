/**
 * StatsCounter tests — GSAP-animated counter over a list of stats. Mocks GSAP
 * the same way the other landing animation tests do, then verifies (a) the dl
 * + dt + dd structure with the right text content and (b) each stat span
 * carries the expected data-stat="<index>" attribute used by GSAP's selector.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const { gsapHookSpy, fromSpy, toArraySpy } = vi.hoisted(() => ({
  gsapHookSpy: vi.fn(),
  fromSpy: vi.fn(),
  toArraySpy: vi.fn(() => []),
}));

// Same useEffect-deferred pattern as ScrollReveal — needed because
// StatsCounter reads containerRef.current before iterating.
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
    from: fromSpy,
    utils: { toArray: toArraySpy },
  },
}));
vi.mock('gsap/ScrollTrigger', () => ({ ScrollTrigger: {} }));

// eslint-disable-next-line import/order
import { StatsCounter } from '@/landing/StatsCounter';

const STATS = [
  { label: 'Duelos', value: 100, suffix: '+' },
  { label: 'Jugadores', value: 50 },
  { label: 'Bote', value: 1000, prefix: '$' },
];

describe('StatsCounter — structure', () => {
  it('SC.1 — renders a description list with all labels and values', () => {
    render(<StatsCounter stats={STATS} />);
    expect(screen.getByText('Duelos')).toBeInTheDocument();
    expect(screen.getByText('100')).toBeInTheDocument();
    expect(screen.getByText('50')).toBeInTheDocument();
    expect(screen.getByText('1000')).toBeInTheDocument();
  });

  it('SC.2 — renders prefix and suffix tokens', () => {
    render(<StatsCounter stats={STATS} />);
    expect(screen.getByText('+')).toBeInTheDocument();
    expect(screen.getByText('$')).toBeInTheDocument();
  });

  it('SC.3 — assigns data-stat="<index>" to each value span', () => {
    const { container } = render(<StatsCounter stats={STATS} />);
    expect(container.querySelector('[data-stat="0"]')).toHaveTextContent('100');
    expect(container.querySelector('[data-stat="1"]')).toHaveTextContent('50');
    expect(container.querySelector('[data-stat="2"]')).toHaveTextContent('1000');
  });
});

describe('StatsCounter — GSAP wiring', () => {
  it('SC.4 — useGSAP fires once on mount', () => {
    gsapHookSpy.mockClear();
    render(<StatsCounter stats={STATS} />);
    expect(gsapHookSpy).toHaveBeenCalledTimes(1);
  });

  it('SC.5 — empty stats array does not call gsap.from', () => {
    fromSpy.mockClear();
    render(<StatsCounter stats={[]} />);
    expect(fromSpy).not.toHaveBeenCalled();
  });
});
