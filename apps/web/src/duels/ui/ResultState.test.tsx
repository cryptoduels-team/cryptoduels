/**
 * ResultState — outcome rendering, prize summary, txHash gate, action wiring.
 *
 * Stubs DuelPlayerCard (the heavy child) by intercepting via vi.mock so the test
 * asserts the variant prop ResultState passes, not the card's internal markup.
 * Framer-motion stubs come from the global alias in vitest.config.ts.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
  } & Record<string, unknown>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@/duels/ui/DuelPlayerCard', () => ({
  DuelPlayerCard: ({
    variant,
    address,
    label,
    resultText,
    isYou,
  }: {
    variant: string;
    address: string;
    label: string;
    resultText: string;
    isYou: boolean;
  }) => (
    <div
      data-testid={`player-card-${label}`}
      data-variant={variant}
      data-address={address}
      data-result={resultText}
      data-is-you={isYou ? 'true' : 'false'}
    />
  ),
}));

// eslint-disable-next-line import/order
import { ResultState } from '@/duels/ui/ResultState';

const baseResult = {
  outcome: 'win' as 'win' | 'draw' | 'lose',
  prizeAmount: '1.94',
  feeAmount: '0.06',
  entryAmount: '1.00',
  playerResult: 'HEADS',
  opponentResult: 'TAILS',
  txHash: null as string | null,
};

const baseProps = {
  result: baseResult,
  playerAddress: '0xplayer000000000000000000000000000000000a',
  opponentAddress: '0xopponentbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  onPlayAgain: vi.fn(),
};

beforeEach(() => {
  baseProps.onPlayAgain = vi.fn();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('ResultState — outcome heading branches', () => {
  it('RST.1 — outcome=win renders "¡Ganaste!" + prize, player card variant=winner', () => {
    render(
      <ResultState
        {...baseProps}
        result={{ ...baseResult, outcome: 'win' }}
      />,
    );
    expect(screen.getByRole('heading', { level: 1, name: /¡Ganaste!/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Ganaste 1\.94 USDC/i)).toBeInTheDocument();
    expect(screen.getByText(/Añadido a tu balance/i)).toBeInTheDocument();
    expect(screen.getByText(/Comisión: 0\.06 USDC/i)).toBeInTheDocument();
    expect(screen.getByTestId('player-card-Tú')).toHaveAttribute('data-variant', 'winner');
    expect(screen.getByTestId('player-card-Oponente')).toHaveAttribute(
      'data-variant',
      'loser',
    );
  });

  it('RST.2 — outcome=draw renders "Tablas" + funds returned, both card variants=draw', () => {
    render(
      <ResultState
        {...baseProps}
        result={{ ...baseResult, outcome: 'draw' }}
      />,
    );
    expect(screen.getByRole('heading', { level: 1, name: /Tablas/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Fondos devueltos/i)).toBeInTheDocument();
    expect(screen.getByText(/\+0\.00 USDC/)).toBeInTheDocument();
    expect(screen.getByTestId('player-card-Tú')).toHaveAttribute('data-variant', 'draw');
    expect(screen.getByTestId('player-card-Oponente')).toHaveAttribute(
      'data-variant',
      'draw',
    );
  });

  it('RST.3 — outcome=lose renders "Perdiste" + deduction, player card variant=loser', () => {
    render(
      <ResultState
        {...baseProps}
        result={{ ...baseResult, outcome: 'lose' }}
      />,
    );
    expect(screen.getByRole('heading', { level: 1, name: /Perdiste/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Perdiste 1\.00 USDC/i)).toBeInTheDocument();
    expect(screen.getByText(/Deducido de tu balance/i)).toBeInTheDocument();
    expect(screen.getByTestId('player-card-Tú')).toHaveAttribute('data-variant', 'loser');
    expect(screen.getByTestId('player-card-Oponente')).toHaveAttribute(
      'data-variant',
      'winner',
    );
  });
});

describe('ResultState — txHash on-chain link', () => {
  const validHex = `0x${'a'.repeat(64)}`;
  const invalidHex = '0xtoo-short';

  it('RST.4 — txHash is a 32-byte hex string renders "Ver on-chain" external link', () => {
    render(
      <ResultState
        {...baseProps}
        result={{ ...baseResult, txHash: validHex }}
      />,
    );
    const link = screen.getByRole('link', { name: /Ver transacción en Ronin/i });
    expect(link).toHaveAttribute('href', `https://app.roninchain.com/tx/${validHex}`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('RST.5 — txHash null does NOT render on-chain link', () => {
    render(<ResultState {...baseProps} result={{ ...baseResult, txHash: null }} />);
    expect(screen.queryByRole('link', { name: /Ver transacción/i })).not.toBeInTheDocument();
  });

  it('RST.6 — txHash invalid format does NOT render on-chain link', () => {
    render(
      <ResultState {...baseProps} result={{ ...baseResult, txHash: invalidHex }} />,
    );
    expect(screen.queryByRole('link', { name: /Ver transacción/i })).not.toBeInTheDocument();
  });
});

describe('ResultState — action buttons', () => {
  it('RST.7 — primary CTA label: "Jugar de nuevo" for win/draw, "Intentar de nuevo" for lose', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <ResultState {...baseProps} result={{ ...baseResult, outcome: 'win' }} />,
    );
    const playAgainWin = screen.getByRole('button', { name: /Jugar de nuevo/i });
    expect(playAgainWin).toBeInTheDocument();
    await user.click(playAgainWin);
    expect(baseProps.onPlayAgain).toHaveBeenCalledTimes(1);

    rerender(
      <ResultState {...baseProps} result={{ ...baseResult, outcome: 'lose' }} />,
    );
    expect(
      screen.getByRole('button', { name: /Intentar de nuevo/i }),
    ).toBeInTheDocument();
  });

  it('RST.8 — "Volver al lobby" link points to /lobby with proper aria-label', () => {
    render(<ResultState {...baseProps} />);
    const lobbyLink = screen.getByRole('link', { name: /Volver al lobby/i });
    expect(lobbyLink).toHaveAttribute('href', '/lobby');
  });
});
