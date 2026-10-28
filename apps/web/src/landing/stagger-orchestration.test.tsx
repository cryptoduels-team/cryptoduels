/**
 * Stagger orchestration — landing game cards animate with a stagger.
 *
 * GamesSection is a server component that renders the real (client)
 * ScrollReveal wrapper with staggerSelector=".game-card-item". We render the
 * REAL component (no stub) and observe the ScrollReveal DOM contract at the
 * animation library boundary — the house convention used by
 * ScrollReveal.test.tsx: mock @gsap/react (defer the effect) and ScrollTrigger,
 * spy gsap.fromTo, but keep gsap.utils.toArray REAL so the selector is proven
 * to resolve the actual rendered cards end-to-end.
 */

import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fromToSpy } = vi.hoisted(() => ({
  fromToSpy: vi.fn(),
}));

// Defer the useGSAP callback to a post-mount effect so containerRef is populated
// when it runs — mirrors real @gsap/react (useLayoutEffect) closely enough for
// DOM-contract assertions.
vi.mock('@gsap/react', async () => {
  const React = await vi.importActual<typeof import('react')>('react');
  return {
    useGSAP: (fn: () => void) => {
      React.useEffect(() => {
        fn();
      }, []);
    },
  };
});

// Keep gsap.utils.toArray REAL (actual DOM resolution); spy gsap.fromTo.
vi.mock('gsap', async () => {
  const actual = await vi.importActual<{ default: { utils: { toArray: unknown } } }>('gsap');
  return {
    default: {
      registerPlugin: vi.fn(),
      utils: actual.default.utils,
      fromTo: fromToSpy,
      from: vi.fn(),
    },
  };
});
vi.mock('gsap/ScrollTrigger', () => ({ ScrollTrigger: {} }));

vi.mock('@/landing/gsap-config', () => ({
  getSplitText: vi.fn(() => null),
  quickTo: vi.fn().mockReturnValue(() => {}),
}));

import { GamesSection } from '@/landing/GamesSection';

describe('Stagger orchestration — real GamesSection', () => {
  beforeEach(() => {
    fromToSpy.mockClear();
  });

  it('SO.1 — renders a labelled section with its heading', () => {
    render(<GamesSection />);
    const heading = screen.getByRole('heading', {
      level: 2,
      name: 'Seis formas de ganar. Una sola regla.',
    });
    expect(heading).toHaveAttribute('id', 'games-heading');
    const section = screen.getByRole('region', { name: 'Seis formas de ganar. Una sola regla.' });
    expect(section).toHaveAttribute('aria-labelledby', 'games-heading');
  });

  it('SO.2 — renders all 6 game cards with their headings', () => {
    render(<GamesSection />);
    expect(screen.getByRole('heading', { level: 3, name: 'Cara o cruz' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Dados' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Mayor o menor' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Piedra, papel o tijera' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Ajedrez' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Pong' })).toBeInTheDocument();
  });

  it('SO.3 — renders exactly 6 stagger targets (.game-card-item)', () => {
    const { container } = render(<GamesSection />);
    expect(container.querySelectorAll('.game-card-item')).toHaveLength(6);
  });

  it('SO.4 — animates the 6 rendered cards with stagger 0.2 via gsap.fromTo', () => {
    const { container } = render(<GamesSection />);
    const cards = Array.from(container.querySelectorAll('.game-card-item'));
    expect(cards).toHaveLength(6);

    expect(fromToSpy).toHaveBeenCalledTimes(1);
    const [targets, fromVars, toVars] = fromToSpy.mock.calls[0];
    // The stagger selector resolved to the real rendered cards (not a stub list).
    expect(targets).toEqual(cards);
    expect(fromVars).toMatchObject({ autoAlpha: 0 });
    expect(toVars).toMatchObject({ autoAlpha: 1, stagger: 0.2 });
  });
});
