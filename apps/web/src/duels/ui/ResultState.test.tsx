/**
 * ResultState — outcome rendering, prize summary, txHash gate, action wiring.
 *
 * Stubs DuelPlayerCard (the heavy child) by intercepting via vi.mock so the test
 * asserts the variant prop ResultState passes, not the card's internal markup.
 * Framer-motion stubs come from the global alias in vitest.config.ts.
 *
 * Draw test removed: per-product-rule draws are impossible.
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
  it('RST.1 — outcome=win renders the win heading + prize, player card variant=winner', () => {
    render(<ResultState {...baseProps} result={{ ...baseResult, outcome: 'win' }} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Ganaste.' })).toBeInTheDocument();
    expect(screen.getByText('Duelo resuelto · ganado')).toBeInTheDocument();
    expect(screen.getByLabelText(/Ganaste 1\.94 USDC/i)).toBeInTheDocument();
    expect(screen.getByText(/acreditados en tu saldo/i)).toBeInTheDocument();
    expect(screen.getByText('Comisión')).toBeInTheDocument();
    expect(screen.getByText('0.06 USDC')).toBeInTheDocument();
    expect(screen.getByTestId('player-card-Tú')).toHaveAttribute('data-variant', 'winner');
    expect(screen.getByTestId('player-card-Oponente')).toHaveAttribute('data-variant', 'loser');
  });

  it('RST.2 — outcome=lose renders the lose heading + deduction, player card variant=loser', () => {
    render(<ResultState {...baseProps} result={{ ...baseResult, outcome: 'lose' }} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Perdiste.' })).toBeInTheDocument();
    expect(screen.getByText('Duelo resuelto · perdido')).toBeInTheDocument();
    expect(screen.getByLabelText(/Perdiste 1\.00 USDC/i)).toBeInTheDocument();
    expect(screen.getByText(/cobrados del bote/i)).toBeInTheDocument();
    expect(screen.getByTestId('player-card-Tú')).toHaveAttribute('data-variant', 'loser');
    expect(screen.getByTestId('player-card-Oponente')).toHaveAttribute('data-variant', 'winner');
  });
});

describe('ResultState — txHash on-chain link', () => {
  const validHex = `0x${'a'.repeat(64)}`;
  const invalidHex = '0xtoo-short';

  it('RST.3 — txHash is a 32-byte hex string renders "Ver el duelo on-chain" external link', () => {
    render(<ResultState {...baseProps} result={{ ...baseResult, txHash: validHex }} />);
    const link = screen.getByRole('link', { name: /Ver el duelo on-chain/i });
    expect(link).toHaveAttribute('href', `https://app.roninchain.com/tx/${validHex}`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('RST.4 — txHash null does NOT render on-chain link', () => {
    render(<ResultState {...baseProps} result={{ ...baseResult, txHash: null }} />);
    expect(screen.queryByRole('link', { name: /Ver el duelo on-chain/i })).not.toBeInTheDocument();
  });

  it('RST.5 — txHash invalid format does NOT render on-chain link', () => {
    render(<ResultState {...baseProps} result={{ ...baseResult, txHash: invalidHex }} />);
    expect(screen.queryByRole('link', { name: /Ver el duelo on-chain/i })).not.toBeInTheDocument();
  });
});

describe('ResultState — action buttons', () => {
  it('RST.6 — primary CTA always offers the rematch, works on click', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <ResultState {...baseProps} result={{ ...baseResult, outcome: 'win' }} />,
    );
    const rematchWin = screen.getByRole('button', { name: /Revancha por 1\.00 USDC/i });
    expect(rematchWin).toBeInTheDocument();
    await user.click(rematchWin);
    expect(baseProps.onPlayAgain).toHaveBeenCalledTimes(1);

    rerender(<ResultState {...baseProps} result={{ ...baseResult, outcome: 'lose' }} />);
    expect(screen.getByRole('button', { name: /Revancha por 1\.00 USDC/i })).toBeInTheDocument();
  });

  it('RST.7 — "Volver a la arena" link points to /lobby with proper aria-label', () => {
    render(<ResultState {...baseProps} />);
    const lobbyLink = screen.getByRole('link', { name: /Volver a la arena/i });
    expect(lobbyLink).toHaveAttribute('href', '/lobby');
  });
});

describe('ResultState — frame 05/06 receipt', () => {
  it('RST.8 — both rolls reach their own card', () => {
    render(<ResultState {...baseProps} />);

    expect(screen.getByTestId('player-card-Tú')).toHaveAttribute('data-result', 'HEADS');
    expect(screen.getByTestId('player-card-Oponente')).toHaveAttribute('data-result', 'TAILS');
  });

  it('RST.9 — the receipt always states the fee', () => {
    render(<ResultState {...baseProps} />);

    expect(screen.getByRole('region', { name: 'Recibo del duelo' })).toBeInTheDocument();
    expect(screen.getByText('Comisión')).toBeInTheDocument();
    expect(screen.getByText('0.06 USDC')).toBeInTheDocument();
  });

  it('RST.10 — the transaction row appears only with a real 64-hex hash', () => {
    const txHash = `0x${'ab'.repeat(32)}`;
    const { rerender } = render(<ResultState {...baseProps} result={{ ...baseResult, txHash }} />);
    expect(screen.getByText('Transacción')).toBeInTheDocument();
    expect(screen.getByText('0xabab…abab')).toBeInTheDocument();

    rerender(<ResultState {...baseProps} result={{ ...baseResult, txHash: null }} />);
    expect(screen.queryByText('Transacción')).toBeNull();
  });

  it('RST.11 — a malformed hash is treated as no hash at all', () => {
    const { container } = render(
      <ResultState {...baseProps} result={{ ...baseResult, txHash: '0xdeadbeef' }} />,
    );

    expect(screen.queryByText('Transacción')).toBeNull();
    // No placeholder standing in for the missing value.
    expect(container.textContent).not.toMatch(/—|N\/A|\bnull\b/);
  });

  it('RST.12 — the withdrawal shortcut is offered on a win only', () => {
    const { rerender } = render(
      <ResultState {...baseProps} result={{ ...baseResult, outcome: 'win' }} />,
    );
    expect(screen.getByRole('link', { name: /Retirar USDC/i })).toHaveAttribute(
      'href',
      '/wallet/withdraw',
    );

    rerender(<ResultState {...baseProps} result={{ ...baseResult, outcome: 'lose' }} />);
    expect(screen.queryByRole('link', { name: /Retirar USDC/i })).toBeNull();
  });

  it('RST.13 — no VRF request row: DuelResult carries no request id', () => {
    render(<ResultState {...baseProps} result={{ ...baseResult, outcome: 'win' }} />);

    // The design prints this row; the app has no such field, so it is omitted
    // instead of being filled with a placeholder (spec S5).
    expect(screen.queryByText('SOLICITUD VRF')).not.toBeInTheDocument();
  });

  it('RST.14 — hides the VRF request row on fallback resolution', () => {
    render(
      <ResultState
        {...baseProps}
        result={{ ...baseResult, outcome: 'win', resolutionSource: 'fallback' }}
      />,
    );

    expect(screen.queryByText('SOLICITUD VRF')).not.toBeInTheDocument();
  });
});
