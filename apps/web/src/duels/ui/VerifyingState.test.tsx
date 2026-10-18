import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

// Stub DuelPlayerCard — observe what it receives, but don't render its internals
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

import { VerifyingState } from '@/duels/ui/VerifyingState';

describe('VerifyingState', () => {
  it('VS.1 — renders heading "Verificando…"', () => {
    render(
      <VerifyingState playerAddress="0xabc" opponentAddress="0xdef" onBackToLobby={() => {}} />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Verificando…' })).toBeInTheDocument();
  });

  it('VS.2 — renders both player cards with verifying variant', () => {
    render(
      <VerifyingState playerAddress="0xabc" opponentAddress="0xdef" onBackToLobby={() => {}} />,
    );
    const self = screen.getByTestId('player-card-self');
    const opponent = screen.getByTestId('player-card-opponent');
    expect(self).toHaveAttribute('data-variant', 'verifying');
    expect(self).toHaveAttribute('data-address', '0xabc');
    expect(self).toHaveAttribute('data-label', 'Tú');
    expect(opponent).toHaveAttribute('data-variant', 'verifying');
    expect(opponent).toHaveAttribute('data-address', '0xdef');
    expect(opponent).toHaveAttribute('data-label', 'Oponente');
  });

  it('VS.3 — shows honest status message with "en proceso on-chain"', () => {
    render(
      <VerifyingState playerAddress="0xabc" opponentAddress="0xdef" onBackToLobby={() => {}} />,
    );
    expect(screen.getByText('La resolución está en proceso on-chain')).toBeInTheDocument();
  });

  it('VS.4 — shows realistic waiting range (< 15 minutes)', () => {
    render(
      <VerifyingState playerAddress="0xabc" opponentAddress="0xdef" onBackToLobby={() => {}} />,
    );
    // The max range from normalSettlementRange
    expect(screen.getByText(/menos de 15 minutos/)).toBeInTheDocument();
  });

  it('VS.5 — shows "el sistema sigue verificando…"', () => {
    render(
      <VerifyingState playerAddress="0xabc" opponentAddress="0xdef" onBackToLobby={() => {}} />,
    );
    expect(screen.getByText('El sistema sigue verificando…')).toBeInTheDocument();
  });

  it('VS.6 — has aria-live polite status region', () => {
    const { container } = render(
      <VerifyingState playerAddress="0xabc" opponentAddress="0xdef" onBackToLobby={() => {}} />,
    );
    const status = container.querySelector('[aria-live="polite"]')!;
    expect(status).toHaveAttribute('aria-atomic', 'true');
  });

  it('VS.7 — renders verification badge with shield + Ronin text', () => {
    render(
      <VerifyingState playerAddress="0xabc" opponentAddress="0xdef" onBackToLobby={() => {}} />,
    );
    expect(screen.getByText('Resultado verificado en Ronin blockchain')).toBeInTheDocument();
  });

  it('VS.8 — does NOT claim a refund (truthful UI contract)', () => {
    render(
      <VerifyingState playerAddress="0xabc" opponentAddress="0xdef" onBackToLobby={() => {}} />,
    );
    // VerifyingState must never say "reembolsado", "reembolso", or "tu saldo"
    expect(screen.queryByText(/reembolsado/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/reembolso/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/tu saldo/i)).not.toBeInTheDocument();
  });

  it('VS.9 — renders a working lobby button (not a dead affordance)', async () => {
    const onBackToLobby = vi.fn();
    render(
      <VerifyingState
        playerAddress="0xabc"
        opponentAddress="0xdef"
        onBackToLobby={onBackToLobby}
      />,
    );
    // No dead/disabled control with "Seguir verificando on-chain"
    expect(screen.queryByText(/seguir verificando on-chain/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /volver al lobby/i })).toBeInTheDocument();
    // The button fires the callback
    await userEvent.click(screen.getByRole('button', { name: /volver al lobby/i }));
    expect(onBackToLobby).toHaveBeenCalledOnce();
  });
});
