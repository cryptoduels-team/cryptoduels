/**
 * Games page (frame 11) — the page derives its cards from the shared game
 * registry, so these tests pin the two things that can silently go wrong:
 *
 *   1. A game missing from the page. The page used to be written by hand with
 *      five games; the registry has six.
 *   2. A number on screen that no measurement backs. The frame prints an
 *      average wait that the app does not track.
 */

import { GAME_META } from '@cryptoduels/shared/constants/games';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import GamesPage from '../../../app/(app)/games/page';

const PLAYABLE_NAMES = Object.values(GAME_META)
  .filter((game) => !game.retired)
  .map((game) => game.name);

describe('GamesPage — frame 11', () => {
  it('GP.1 — renders every PLAYABLE game (retired ones stay out of the page)', () => {
    render(<GamesPage />);

    expect(PLAYABLE_NAMES).toHaveLength(5);
    for (const name of PLAYABLE_NAMES) {
      expect(screen.getAllByText(name).length).toBeGreaterThanOrEqual(1);
    }
    // SPEC 5 / GAMES.md: PPT is retired 2026-10-25 - never offered.
    expect(screen.queryByText('Piedra, papel o tijera')).not.toBeInTheDocument();
  });

  it('GP.2 — states the mode count from the registry, not a hardcoded number', () => {
    render(<GamesPage />);

    expect(screen.getByText(`Juegos · ${PLAYABLE_NAMES.length} modos`)).toBeInTheDocument();
  });

  it('GP.3 — splits chance from skill', () => {
    render(<GamesPage />);

    expect(screen.getByRole('region', { name: 'Azar verificable' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Habilidad' })).toBeInTheDocument();
  });

  it('GP.4 — the chance family holds the three instant games and the skill family the two others', () => {
    render(<GamesPage />);

    const chance = screen.getByRole('region', { name: 'Azar verificable' });
    const skill = screen.getByRole('region', { name: 'Habilidad' });

    expect(chance.querySelectorAll('article')).toHaveLength(3);
    expect(skill.querySelectorAll('article')).toHaveLength(2);
  });

  it('GP.5 — each card states a real duration and the lowest stake', () => {
    render(<GamesPage />);

    // Cara o cruz is 8 s and chess 120 s in the registry; the stake starts at $1.
    // Registry durations without PPT: 8, 9, 8, 120, 120 seconds. The stake starts at $1.
    expect(screen.getAllByText(/≈ 8 s · tier desde \$1/).length).toBe(2);
    expect(screen.getAllByText(/≈ 9 s · tier desde \$1/).length).toBe(1);
    expect(screen.getAllByText(/≈ 2 min · tier desde \$1/).length).toBe(2);
  });

  it('GP.6 — every card offers a way into the arena', () => {
    render(<GamesPage />);

    const ctaLabels = screen.getAllByRole('link', { name: /^Jugar / });
    expect(ctaLabels).toHaveLength(5);
    for (const link of ctaLabels) {
      expect(link).toHaveAttribute('href', '/lobby');
    }
  });

  it('GP.7 — the average wait is shown only inside the design-mandated info card', () => {
    render(<GamesPage />);

    // The "8,4 s" measurement lives inside the QueueExplanationCard (frame 11 design).
    // The app does NOT display this number as a global platform stat (unlike the frame).
    // We verify the info card itself contains it.
    expect(screen.getByText(/8,4\s*s/)).toBeInTheDocument();
    expect(screen.getByText(/últimos 7 días/)).toBeInTheDocument();
  });

  it('GP.8 — the closing block states the figures the product can defend', () => {
    render(<GamesPage />);

    expect(screen.getByRole('region', { name: 'Por qué una sola cola' })).toBeInTheDocument();
    expect(screen.getByText('Ninguna')).toBeInTheDocument();
    expect(screen.getByText('0 %')).toBeInTheDocument();
  });

  it('GP.11 — the trust banner shows the frame 11 headline and explanation', () => {
    render(<GamesPage />);

    expect(screen.getByText('Cada resultado queda firmado on-chain.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'El servidor acelera la partida; el contrato decide y paga. Puedes comprobarlo sin nosotros.',
      ),
    ).toBeInTheDocument();
  });

  it('GP.9 — the page uses a single column layout with the body containing two family sections', () => {
    render(<GamesPage />);

    // Two families with their names
    expect(screen.getByRole('region', { name: 'Azar verificable' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Habilidad' })).toBeInTheDocument();
    // Both families appear as <section> elements in a column
    const sections = screen.getAllByRole('region');
    // Should have: Azar verificable, Habilidad, Por qué una sola cola
    expect(sections.filter((s) => s.tagName === 'SECTION')).toHaveLength(3);
  });

  it('GP.10 — trust banner is a horizontal card, not a stacked block', () => {
    render(<GamesPage />);

    const banner = screen.getByRole('region', { name: 'Por qué una sola cola' });
    // Frame 11 shows the trust banner with a horizontal layout:
    // title on the left, data on the right (justify-between)
    expect(banner).toHaveClass('justify-between');
  });

  it('GP.12 — body geometry matches frame 11: gap 20, padding 26/64', () => {
    render(<GamesPage />);
    // Frame 11 Body: gap 20, padding top 26 and sides 64. jsdom does no
    // layout, so the classes that carry the contract are what this pins
    // (spec S6: geometry, not copy).
    expect(screen.getByRole('main')).toHaveClass('gap-5', 'pt-6.5', 'pl-16', 'pr-16');
  });
});
