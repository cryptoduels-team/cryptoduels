/**
 * MatchmakingNav tests — top nav with logo / Lobby link / balance pill.
 * hideBalance prop toggles balance display.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MatchmakingNav } from '@/matchmaking/ui/MatchmakingNav';

describe('MatchmakingNav', () => {
  it('MN.1 — renders nav with aria-label "Navegación matchmaking"', () => {
    render(<MatchmakingNav balance="100.00" />);
    expect(screen.getByRole('navigation', { name: 'Navegación matchmaking' })).toBeInTheDocument();
  });

  it('MN.2 — renders CryptoDuels logo link to /', () => {
    render(<MatchmakingNav balance="100.00" />);
    expect(screen.getByRole('link', { name: /CryptoDuels/ })).toHaveAttribute('href', '/');
  });

  it('MN.3 — renders Lobby link to /lobby', () => {
    render(<MatchmakingNav balance="100.00" />);
    expect(screen.getByRole('link', { name: 'Lobby' })).toHaveAttribute('href', '/lobby');
  });

  it('MN.4 — hideBalance=false (default): renders balance + USDC label + aria-label with amount', () => {
    render(<MatchmakingNav balance="100.00" />);
    expect(screen.getByText('Balance')).toBeInTheDocument();
    expect(screen.getByText('100.00')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Balance: 100.00 USDC' })).toBeInTheDocument();
  });

  it('MN.5 — hideBalance=true: renders "En juego…" placeholder + hidden aria-label', () => {
    render(<MatchmakingNav balance="100.00" hideBalance />);
    expect(screen.getByText('En juego…')).toBeInTheDocument();
    expect(
      screen.getByRole('status', { name: 'Balance oculto durante el duelo' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('100.00')).not.toBeInTheDocument();
  });
});
