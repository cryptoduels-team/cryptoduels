/**
 * GamesFamily — the family block of frame 11 (two/four-column card row).
 *
 * The page composes these cards from GAME_META, so what matters here is the
 * contract GamesPage leans on: the section is labelled with the family name,
 * every registry game gets one card, and each card's link names its game for
 * screen readers. Fixtures come from the registry itself — the component must
 * render whatever the caller passes, never a hand-written copy of the meta.
 */

import { GAME_META } from '@cryptoduels/shared/constants/games';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GamesFamily } from '@/games/ui/GamesFamily';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const COIN_FLIP = Object.values(GAME_META).filter((game) => game.slug === 'coin-flip');

const formatDuration = (seconds: number) => `${seconds} s`;

function renderFamily() {
  return render(
    <GamesFamily
      title="Azar verificable"
      rule="Cola única · el servidor asigna el juego"
      games={COIN_FLIP}
      formatDuration={formatDuration}
      stakeLabel="desde $1"
    />,
  );
}

describe('GamesFamily', () => {
  it('GF.1 — the section carries the family name as its accessible label', () => {
    renderFamily();
    expect(screen.getByRole('region', { name: 'Azar verificable' })).toBeInTheDocument();
  });

  it('GF.2 — each game renders name, rule line and a labelled link', () => {
    renderFamily();
    // Pin the fixture itself: a second registry game reusing this slug would
    // otherwise change what the assertions below are looking at.
    expect(COIN_FLIP).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Cara o cruz' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Jugar Cara o cruz en la arena' })).toHaveAttribute(
      'href',
      '/lobby',
    );
    expect(screen.getByText('8 s · tier desde $1')).toBeInTheDocument();
  });
});
