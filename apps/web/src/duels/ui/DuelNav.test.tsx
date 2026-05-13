/**
 * DuelNav tests — top nav with logo + balance pill. Covers:
 *   - nav role + aria-label "Navegación duelo"
 *   - logo link to "/"
 *   - default (hideBalance=false): balance label + value + USDC, full aria-label
 *   - hideBalance=true: "En juego…" placeholder + masked aria-label
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DuelNav } from '@/duels/ui/DuelNav';

describe('DuelNav — structure', () => {
  it('DN.1 — renders nav with aria-label "Navegación duelo"', () => {
    render(<DuelNav balance="100.00" />);
    expect(screen.getByRole('navigation', { name: 'Navegación duelo' })).toBeInTheDocument();
  });

  it('DN.2 — logo link points to "/" with aria-label', () => {
    render(<DuelNav balance="100.00" />);
    const logo = screen.getByRole('link', { name: 'CryptoDuels — inicio' });
    expect(logo).toHaveAttribute('href', '/');
  });
});

describe('DuelNav — balance visibility', () => {
  it('DN.3 — hideBalance=false (default): shows "Balance" + amount + USDC + full aria-label', () => {
    render(<DuelNav balance="100.00" />);
    expect(screen.getByText('Balance')).toBeInTheDocument();
    expect(screen.getByText('100.00')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Balance: 100.00 USDC' })).toBeInTheDocument();
  });

  it('DN.4 — hideBalance=true: shows "En juego…" placeholder + masked aria-label', () => {
    render(<DuelNav balance="100.00" hideBalance />);
    expect(screen.getByText('En juego…')).toBeInTheDocument();
    expect(
      screen.getByRole('status', { name: 'Balance oculto durante el duelo' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('100.00')).not.toBeInTheDocument();
  });
});
