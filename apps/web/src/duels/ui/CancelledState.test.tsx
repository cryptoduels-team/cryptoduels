import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CancelledState } from './CancelledState';

describe('CancelledState', () => {
  it('renders heading, reason and lobby button', () => {
    render(
      <CancelledState
        reason="emergency"
        entryAmount="5.00"
        onPlayAgain={() => {}}
        onBackToLobby={() => {}}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Duelo cancelado' })).toBeInTheDocument();
    expect(screen.getByText('Cancelado por seguridad')).toBeInTheDocument();
  });

  it('renders and fires Jugar de nuevo button', async () => {
    const onPlayAgain = vi.fn();
    render(
      <CancelledState
        reason="emergency"
        entryAmount="5.00"
        onPlayAgain={onPlayAgain}
        onBackToLobby={() => {}}
      />,
    );

    const button = screen.getByRole('button', { name: /jugar de nuevo/i });
    expect(button).toBeInTheDocument();
    await userEvent.click(button);
    expect(onPlayAgain).toHaveBeenCalledOnce();
  });

  it('renders and fires Volver al lobby button', async () => {
    const onBackToLobby = vi.fn();
    render(
      <CancelledState
        reason="expired"
        entryAmount="25.00"
        onPlayAgain={() => {}}
        onBackToLobby={onBackToLobby}
      />,
    );

    const button = screen.getByRole('button', { name: /volver al lobby/i });
    expect(button).toBeInTheDocument();
    await userEvent.click(button);
    expect(onBackToLobby).toHaveBeenCalledOnce();
  });

  it('emergency reason: truthful copy about balance already back', () => {
    render(
      <CancelledState
        reason="emergency"
        entryAmount="5.00"
        onPlayAgain={() => {}}
        onBackToLobby={() => {}}
      />,
    );
    expect(screen.getByText(/El operador canceló el duelo por seguridad/)).toBeInTheDocument();
    expect(screen.getByText(/ya está de vuelta en tu saldo de CryptoDuels/)).toBeInTheDocument();
  });

  it('expired reason: truthful copy about balance already back', () => {
    render(
      <CancelledState
        reason="expired"
        entryAmount="10.00"
        onPlayAgain={() => {}}
        onBackToLobby={() => {}}
      />,
    );
    expect(screen.getByText(/El duelo superó su plazo de expiración on-chain/)).toBeInTheDocument();
    expect(screen.getByText(/ya está de vuelta en tu saldo de CryptoDuels/)).toBeInTheDocument();
  });

  it('does NOT claim a refund is travelling (truthful UI contract)', () => {
    render(
      <CancelledState
        reason="emergency"
        entryAmount="5.00"
        onPlayAgain={() => {}}
        onBackToLobby={() => {}}
      />,
    );
    // Must not claim "se reembolsó a tu saldo" (past tense refund claim)
    // The new copy says "el saldo ya está de vuelta" (state-of-fact)
    expect(screen.queryByText(/se reembolsó a tu saldo/i)).not.toBeInTheDocument();
  });

  it('renders reason label for each valid reason', () => {
    render(
      <CancelledState
        reason="emergency"
        entryAmount="5.00"
        onPlayAgain={() => {}}
        onBackToLobby={() => {}}
      />,
    );
    expect(screen.getByText('Cancelado por seguridad')).toBeInTheDocument();
  });

  it('renders reason label for expired reason', () => {
    render(
      <CancelledState
        reason="expired"
        entryAmount="5.00"
        onPlayAgain={() => {}}
        onBackToLobby={() => {}}
      />,
    );
    expect(screen.getByText('Duelo expirado')).toBeInTheDocument();
  });

  it('renders the refunded amount inline with the explanation', () => {
    render(
      <CancelledState
        reason="emergency"
        entryAmount="12.50"
        onPlayAgain={() => {}}
        onBackToLobby={() => {}}
      />,
    );
    // The amount lives in its own mono span inside the sentence, so assert the
    // rendered node rather than a regex spanning two text nodes.
    expect(screen.getByText('12.50 USDC')).toBeInTheDocument();
  });

  it('uses "saldo de CryptoDuels" not "billetera"', () => {
    render(
      <CancelledState
        reason="emergency"
        entryAmount="5.00"
        onPlayAgain={() => {}}
        onBackToLobby={() => {}}
      />,
    );
    // Must not say "billetera"
    expect(screen.queryByText(/tu billetera/i)).not.toBeInTheDocument();
    // Must say "saldo de CryptoDuels"
    expect(screen.getByText(/saldo de CryptoDuels/)).toBeInTheDocument();
  });
});
