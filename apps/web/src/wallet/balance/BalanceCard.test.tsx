/**
 * BalanceCard tests — render shape + internal breakdown tiles.
 *
 * Pure UI component. Renders balance value + 3 internal tiles
 * (DISPONIBLE / EN JUEGO (CUSTODIA) / EN RETIRO) + ≈ USD equivalent.
 * No navigation links — those live in the wallet header (WalletOverviewInner).
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BalanceCard } from '@/wallet/balance/BalanceCard';

describe('BalanceCard', () => {
  it('BC.1 — renders the balance value passed via prop', () => {
    render(<BalanceCard balance="250.00" available="200.00" escrow="30.00" withdrawal="20.00" />);
    expect(screen.getByText('250.00')).toBeInTheDocument();
  });

  it('BC.2 — shows "SALDO TOTAL" eyebrow label', () => {
    render(<BalanceCard balance="100.00" available="80.00" escrow="10.00" withdrawal="10.00" />);
    expect(screen.getByText('SALDO TOTAL')).toBeInTheDocument();
  });

  it('BC.3 — shows the ≈ USD equivalent label (1:1 USDC = USD assumption)', () => {
    render(<BalanceCard balance="42.50" available="40.00" escrow="2.00" withdrawal="0.50" />);
    expect(screen.getByText(/≈ \$42\.50 USD/)).toBeInTheDocument();
  });

  it('BC.4 — renders three internal breakdown tiles', () => {
    render(<BalanceCard balance="100.00" available="80.00" escrow="10.00" withdrawal="10.00" />);
    expect(screen.getByText('DISPONIBLE')).toBeInTheDocument();
    expect(screen.getByText('EN JUEGO (CUSTODIA)')).toBeInTheDocument();
    expect(screen.getByText('EN RETIRO')).toBeInTheDocument();
  });

  it('BC.5 — available tile renders the passed available value', () => {
    render(<BalanceCard balance="100.00" available="80.00" escrow="10.00" withdrawal="10.00" />);
    expect(screen.getByText('80.00')).toBeInTheDocument();
  });

  it('BC.6 — escrow tile renders the passed escrow value', () => {
    render(<BalanceCard balance="100.00" available="80.00" escrow="10.00" withdrawal="10.00" />);
    // The balance card also shows "100.00" in the main balance — check the escrow tile specifically
    // by looking for "EN JUEGO (CUSTODIA)" first, then verifying 10.00 appears nearby.
    const escrowHeading = screen.getByText('EN JUEGO (CUSTODIA)');
    expect(escrowHeading.parentElement?.parentElement?.textContent).toContain('10.00');
  });

  it('BC.7 — withdrawal tile renders the passed withdrawal value', () => {
    render(<BalanceCard balance="100.00" available="80.00" escrow="10.00" withdrawal="10.00" />);
    const withdrawHeading = screen.getByText('EN RETIRO');
    expect(withdrawHeading.parentElement?.parentElement?.textContent).toContain('10.00');
  });
});
