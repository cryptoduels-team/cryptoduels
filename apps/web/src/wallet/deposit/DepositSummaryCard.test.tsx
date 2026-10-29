import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DepositSummaryCard } from './DepositSummaryCard';

/**
 * DepositSummaryCard — the cost summary before a deposit (frame 08).
 *
 * Fund-adjacent contract: the TOTAL A PAGAR row always shows the exact amount
 * the user entered (never a computed value), deposits are never accent/green
 * (no money is received yet), and the balance/destination rows are optional.
 */
describe('DepositSummaryCard', () => {
  it('DSC.1 — shows the four cost rows and the exact total', () => {
    render(<DepositSummaryCard amount="10.00" />);

    expect(screen.getByText('Monto')).toBeInTheDocument();
    expect(screen.getByText('Comisión de plataforma')).toBeInTheDocument();
    expect(screen.getByText('Gas de red')).toBeInTheDocument();
    expect(screen.getByText('TOTAL A PAGAR')).toBeInTheDocument();

    // The amount renders twice: the Monto row and the TOTAL row
    expect(screen.getAllByText('10.00 USDC')).toHaveLength(2);
  });

  it('DSC.2 — the total is neutral ink, never the win-green (deposits pay, they do not win)', () => {
    const { container } = render(<DepositSummaryCard amount="10.00" />);

    // The whole summary must stay neutral-ink for a deposit (no win-green)
    expect(container.querySelector('.text-win')).toBeNull();
  });

  it('DSC.3 — Saldo actual row only renders when a balance is provided', () => {
    const { rerender } = render(<DepositSummaryCard amount="10.00" />);
    expect(screen.queryByText('Saldo actual')).not.toBeInTheDocument();

    rerender(<DepositSummaryCard amount="10.00" currentBalance="38.50" />);
    expect(screen.getByText('Saldo actual')).toBeInTheDocument();
    expect(screen.getByText('38.50 USDC')).toBeInTheDocument();
  });

  it('DSC.4 — destination block renders vault + truncated address when provided', () => {
    render(
      <DepositSummaryCard
        amount="10.00"
        destination="0x1234567890abcdef1234567890abcdef12345678"
      />,
    );

    expect(screen.getByText('DESTINO')).toBeInTheDocument();
    expect(screen.getByText('Vault de CryptoDuels')).toBeInTheDocument();
    expect(screen.getByText('0x1234…5678')).toBeInTheDocument();
  });

  it('DSC.5 — no destination, no destination block', () => {
    render(<DepositSummaryCard amount="10.00" />);

    expect(screen.queryByText('DESTINO')).not.toBeInTheDocument();
  });
});
