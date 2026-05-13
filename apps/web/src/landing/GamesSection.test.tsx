/**
 * GamesSection tests — zig-zag layout of 3 GameCards: instant games, Chess, Pong.
 * Covers section header, all 3 cards present, "Próximamente" badge on coming-soon
 * cards, MiniGameBadges (Cara o cruz / Dados / Mayor/menor), and durations.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { GamesSection } from '@/landing/GamesSection';

describe('GamesSection — header', () => {
  it('GS.1 — renders eyebrow + h2 with id="games-heading"', () => {
    render(<GamesSection />);
    expect(screen.getByText('Juegos instantáneos')).toBeInTheDocument();
    const heading = screen.getByRole('heading', { level: 2, name: '¿A qué puedo jugar?' });
    expect(heading).toHaveAttribute('id', 'games-heading');
  });
});

describe('GamesSection — game cards', () => {
  it('GS.2 — renders all 3 GameCards with their titles', () => {
    render(<GamesSection />);
    expect(screen.getByRole('heading', { level: 3, name: 'Juegos rápidos' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Ajedrez' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Pong' })).toBeInTheDocument();
  });

  it('GS.3 — Chess and Pong cards expose "Próximamente" — 2 badges + 2 duration labels = 4 occurrences', () => {
    render(<GamesSection />);
    // "Próximamente" appears in (a) the corner badge of each coming-soon card
    // and (b) the duration label (same string passed as `duration` prop).
    // 2 coming-soon cards × 2 locations each = 4 nodes total.
    expect(screen.getAllByText('Próximamente')).toHaveLength(4);
  });

  it('GS.4 — Juegos rápidos card shows ~8 seconds duration', () => {
    render(<GamesSection />);
    expect(screen.getByText('~8 segundos')).toBeInTheDocument();
  });
});

describe('GamesSection — MiniGameBadges', () => {
  it('GS.5 — renders Cara o cruz, Dados, Mayor/menor mini badges', () => {
    render(<GamesSection />);
    expect(screen.getByText('Cara o cruz')).toBeInTheDocument();
    expect(screen.getByText('Dados')).toBeInTheDocument();
    expect(screen.getByText('Mayor/menor')).toBeInTheDocument();
  });
});
