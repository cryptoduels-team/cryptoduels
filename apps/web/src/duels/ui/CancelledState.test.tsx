import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CancelledState } from './CancelledState';

describe('CancelledState', () => {
  it('renders heading, reason and lobby button', () => {
    render(
      <CancelledState
        reason="emergency"
        refundedAmount="4.55"
        onPlayAgain={() => {}}
        onBackToLobby={() => {}}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Duelo cancelado' })).toBeInTheDocument();
    expect(screen.getByText('Cancelado por seguridad')).toBeInTheDocument();
  });

  it('states the real refund: the entry fee and the refund cost are not returned', () => {
    render(
      <CancelledState
        reason="expired"
        refundedAmount="4.55"
        onPlayAgain={() => {}}
        onBackToLobby={() => {}}
      />,
    );

    expect(screen.getByText(/4.55 USDC/)).toBeInTheDocument();
    // The contract keeps the entry fee and the keeper bounty: never promise the
    // full entry back on this screen.
    expect(screen.queryByText(/tu entrada de 4.55/i)).not.toBeInTheDocument();
    expect(screen.getByText(/se descuentan la comisión de entrada/i)).toBeInTheDocument();
  });

  it('renders and fires Jugar de nuevo button', async () => {
    const onPlayAgain = vi.fn();
    render(
      <CancelledState
        reason="emergency"
        refundedAmount="4.55"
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
        refundedAmount="25.00"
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
        refundedAmount="4.55"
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
        refundedAmount="10.00"
        onPlayAgain={() => {}}
        onBackToLobby={() => {}}
      />,
    );
    expect(screen.getByText(/El duelo superó su plazo de expiración on-chain/)).toBeInTheDocument();
    expect(screen.getByText(/ya está en tu saldo de CryptoDuels/)).toBeInTheDocument();
  });

  it('does NOT claim a refund is travelling (truthful UI contract)', () => {
    render(
      <CancelledState
        reason="emergency"
        refundedAmount="4.55"
        onPlayAgain={() => {}}
        onBackToLobby={() => {}}
      />,
    );
    // Must not claim "se reembolsó a tu saldo" (past tense refund claim)
    // The new copy says "el saldo ya está de vuelta" (state-of-fact)
    expect(screen.queryByText(/se reembolsó a tu saldo/i)).not.toBeInTheDocument();
  });

  it('dispute reason: full refund without fee (void-on-disagreement)', () => {
    render(
      <CancelledState
        reason="dispute"
        refundedAmount="4.55"
        onPlayAgain={() => {}}
        onBackToLobby={() => {}}
      />,
    );
    expect(screen.getByText('Anulado por disputa')).toBeInTheDocument();
    expect(screen.getByText(/Al no haber acuerdo entre los jugadores/)).toBeInTheDocument();
    expect(screen.getByText(/se devuelve en su totalidad y sin comisión/)).toBeInTheDocument();
  });

  it('renders reason label for each valid reason', () => {
    render(
      <CancelledState
        reason="emergency"
        refundedAmount="4.55"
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
        refundedAmount="4.55"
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
        refundedAmount="12.50"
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
        refundedAmount="4.55"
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
