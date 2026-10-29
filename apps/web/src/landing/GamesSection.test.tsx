/**
 * GamesSection tests — zig-zag layout of 3 GameCards: instant games, Chess, Pong.
 * Covers section header, all 3 cards present, "Próximamente" badge on coming-soon
 * cards, MiniGameBadges (the four chance games), and durations.
 *
 * GamesSection renders its cards through ScrollReveal (GSAP). Real GSAP would
 * apply autoAlpha:0 to the cards on mount, hiding them from accessibility
 * queries — so the GSAP boundary is neutralized with the repo's established
 * mock convention (see ScrollReveal.test.tsx): gsap.utils.toArray stays REAL
 * so GS.6 proves the stagger resolves the actually rendered cards; only fromTo is spied.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const { fromToSpy } = vi.hoisted(() => ({
  fromToSpy: vi.fn(),
}));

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
    },
  };
});
vi.mock('gsap/ScrollTrigger', () => ({ ScrollTrigger: {} }));

import { GamesSection } from '@/landing/GamesSection';

describe('GamesSection — header', () => {
  it('GS.1 — renders eyebrow + h2 with id="games-heading"', () => {
    render(<GamesSection />);
    expect(screen.getByText(/01 \/ Los juegos/)).toBeInTheDocument();
    const heading = screen.getByRole('heading', {
      level: 2,
      name: 'Seis formas de ganar. Una sola regla.',
    });
    expect(heading).toHaveAttribute('id', 'games-heading');
  });
});

describe('GamesSection — game cards', () => {
  it('GS.2 — renders the 5 playable GameCards; PPT is retired and never offered', () => {
    render(<GamesSection />);
    expect(screen.getByRole('heading', { level: 3, name: 'Cara o cruz' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Dados' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Mayor o menor' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Ajedrez' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Pong' })).toBeInTheDocument();
    // SPEC 5 / GAMES.md: retired 2026-10-25 - the landing never offers it.
    expect(screen.queryByText('Piedra, papel o tijera')).not.toBeInTheDocument();
  });

  it('GS.3 — Chess and Pong cards expose "Próximamente" on badges and duration labels', () => {
    render(<GamesSection />);
    // "Próximamente" appears in (a) the corner badge of each coming-soon card
    // and (b) the duration label for Pong (Chess duration is "5-15 min · reloj 5+").
    // 2 badges + 1 Pong duration = 3 nodes total.
    expect(screen.getAllByText('Próximamente')).toHaveLength(3);
  });

  it('GS.4 — instant game cards show ~8-9s durations', () => {
    render(<GamesSection />);
    // Two instant games share the ~8s duration, one shows ~9s.
    expect(screen.getAllByText('≈ 8 s · desde $1')).toHaveLength(2);
    expect(screen.getByText('≈ 9 s · desde $1')).toBeInTheDocument();
  });

  it('GS.5 — renders game descriptions from frame', () => {
    render(<GamesSection />);
    expect(screen.getByText('El VRF decide; 50/50 exacto.')).toBeInTheDocument();
    expect(
      screen.getByText('Dos tiradas distintas. La más alta gana el bote.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Números de 0 a 99, sin empates posibles.')).toBeInTheDocument();
  });
});

describe('GamesSection — grid layout', () => {
  it('GS.6 — renders 5 game cards in a DOM grid (no ScrollReveal needed)', () => {
    const { container } = render(<GamesSection />);
    // Independent source: DOM query of the rendered cards.
    const cards = Array.from(container.querySelectorAll('.game-card-item'));
    expect(cards).toHaveLength(5);

    // The game cards render in a CSS grid; no GSAP animation is required.
    // fromToSpy should not have been called (games no longer use ScrollReveal).
    expect(fromToSpy).not.toHaveBeenCalled();
  });
});
