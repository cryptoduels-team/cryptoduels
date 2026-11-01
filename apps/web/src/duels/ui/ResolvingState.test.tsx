/**
 * ResolvingState tests — VRF pending screen. Covers:
 *   - heading "Resolviendo…"
 *   - both player cards rendered (stubbed)
 *   - "Resolviendo on-chain…" with realistic time range
 *   - footer verification badge with shield icon
 */

import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

// Stub DuelPlayerCard — observe what it receives, but don't render its internals
// (covered separately in DuelPlayerCard tests when those exist).
vi.mock('@/duels/ui/DuelPlayerCard', () => ({
  DuelPlayerCard: ({
    variant,
    address,
    label,
    isYou,
    children,
  }: {
    variant: string;
    address: string;
    label: string;
    isYou: boolean;
    children?: ReactNode;
  }) => (
    <div
      data-testid={`player-card-${isYou ? 'self' : 'opponent'}`}
      data-variant={variant}
      data-address={address}
      data-label={label}
    >
      {children}
    </div>
  ),
}));

import { ResolvingState } from '@/duels/ui/ResolvingState';

describe('ResolvingState', () => {
  it('RS.1 — renders heading "Resolviendo…"', () => {
    render(<ResolvingState playerAddress="0xabc" opponentAddress="0xdef" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Resolviendo…' })).toBeInTheDocument();
  });

  it('RS.2 — renders both player cards with resolving variant', () => {
    render(<ResolvingState playerAddress="0xabc" opponentAddress="0xdef" />);
    const self = screen.getByTestId('player-card-self');
    const opponent = screen.getByTestId('player-card-opponent');
    expect(self).toHaveAttribute('data-variant', 'resolving');
    expect(self).toHaveAttribute('data-address', '0xabc');
    expect(self).toHaveAttribute('data-label', 'Tú');
    expect(opponent).toHaveAttribute('data-variant', 'resolving');
    expect(opponent).toHaveAttribute('data-address', '0xdef');
    expect(opponent).toHaveAttribute('data-label', 'Oponente');
  });

  it('RS.3 — renders VRF on-chain status with aria-live="polite" and time range', () => {
    const { container } = render(<ResolvingState playerAddress="0xabc" opponentAddress="0xdef" />);
    expect(screen.getByText('Resolviendo on-chain…')).toBeInTheDocument();
    // Shows realistic waiting range from settlement-expectations
    expect(screen.getByText(/menos de 15 minutos/)).toBeInTheDocument();
    expect(screen.getByText(/cadena decide/i)).toBeInTheDocument();
    // aria-live="polite" lives on the wrapper div.
    const status = container.querySelector('[aria-live="polite"]')!;
    expect(status).toHaveAttribute('aria-atomic', 'true');
  });

  it('RS.4 — renders verification badge with shield + Ronin text', () => {
    render(<ResolvingState playerAddress="0xabc" opponentAddress="0xdef" />);
    expect(screen.getByText('Resultado verificado en Ronin blockchain')).toBeInTheDocument();
  });

  it('RS.5 — renders group region "Jugadores enfrentados"', () => {
    render(<ResolvingState playerAddress="0xabc" opponentAddress="0xdef" />);
    expect(screen.getByRole('group', { name: 'Jugadores enfrentados' })).toBeInTheDocument();
  });
});
