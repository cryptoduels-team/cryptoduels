/**
 * BalanceCard tests — render shape + accessibility links.
 *
 * Pure UI component. Renders balance string + 2 navigation Links (Depositar
 * to /wallet/deposit, Retirar to /wallet/withdraw). No internal logic to test
 * beyond DOM structure + ARIA attributes.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BalanceCard } from '@/wallet/balance/BalanceCard';

describe('BalanceCard', () => {
  it('BC.1 — renders the balance value passed via prop', () => {
    render(<BalanceCard balance="250.00" />);
    expect(screen.getByText('250.00')).toBeInTheDocument();
  });

  it('BC.2 — shows the USDC currency label next to the balance', () => {
    render(<BalanceCard balance="100.00" />);
    expect(screen.getByText('USDC')).toBeInTheDocument();
  });

  it('BC.3 — shows the ≈ USD equivalent label (1:1 USDC = USD assumption)', () => {
    render(<BalanceCard balance="42.50" />);
    // The component renders "≈ ${balance} USD" — verifies user sees the dollar parity context.
    expect(screen.getByText(/≈ \$42\.50 USD/)).toBeInTheDocument();
  });

  it('BC.4 — Depositar link routes to /wallet/deposit with descriptive aria-label', () => {
    render(<BalanceCard balance="100.00" />);
    const link = screen.getByRole('link', { name: 'Ir a depositar USDC' });
    expect(link).toHaveAttribute('href', '/wallet/deposit');
  });

  it('BC.5 — Retirar link routes to /wallet/withdraw with descriptive aria-label', () => {
    render(<BalanceCard balance="100.00" />);
    const link = screen.getByRole('link', { name: 'Ir a retirar USDC' });
    expect(link).toHaveAttribute('href', '/wallet/withdraw');
  });

  it('BC.6 — eyebrow label "Saldo total" is rendered (UX context for the balance)', () => {
    render(<BalanceCard balance="100.00" />);
    expect(screen.getByText('Saldo total')).toBeInTheDocument();
  });

  it('BC.7 — "Verificado on-chain" badge is rendered below the balance', () => {
    render(<BalanceCard balance="100.00" />);
    expect(screen.getByText('Verificado on-chain')).toBeInTheDocument();
  });
});
