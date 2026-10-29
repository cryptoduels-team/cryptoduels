/**
 * Withdraw summary — money rows.
 *
 * Source-contract: the total is what the user receives after the platform
 * fee, never the gross amount repeated. The product charges no withdrawal
 * fee today (no caller passes one), so the default state keeps every fee
 * row hidden; these cases pin the contract for whoever wires a fee later.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WithdrawSummaryCard } from '@/wallet/withdraw/WithdrawSummaryCard';

describe('WithdrawSummaryCard — total after fee', () => {
  it('WS.1 — no fee: total row stays hidden', () => {
    render(<WithdrawSummaryCard amount="25.00" remainingBalance="40.00" />);
    expect(screen.queryByText('Total a recibir')).not.toBeInTheDocument();
    expect(screen.queryByText('Comisión de retiro')).not.toBeInTheDocument();
  });

  it('WS.2 — with a fee: the total is the amount minus the fee', () => {
    render(<WithdrawSummaryCard amount="25.00" withdrawalFee="0.50" remainingBalance="40.00" />);
    expect(screen.getByText('Comisión de retiro')).toBeInTheDocument();
    expect(screen.getByText('0.50')).toBeInTheDocument();
    expect(screen.getByText('24.5 USDC')).toBeInTheDocument();
  });

  it('WS.3 — fee above the amount: no total is claimed', () => {
    render(<WithdrawSummaryCard amount="25.00" withdrawalFee="30.00" remainingBalance="40.00" />);
    expect(screen.queryByText('Total a recibir')).not.toBeInTheDocument();
  });

  it('WS.4 — unparseable figures: no total is claimed', () => {
    render(<WithdrawSummaryCard amount="25.00" withdrawalFee="nada" remainingBalance="40.00" />);
    expect(screen.queryByText('Total a recibir')).not.toBeInTheDocument();
  });

  it('WS.5 — a fee equal to the amount shows an honest zero total', () => {
    render(<WithdrawSummaryCard amount="25.00" withdrawalFee="25.00" remainingBalance="40.00" />);
    expect(screen.getByText('Total a recibir')).toBeInTheDocument();
    expect(screen.getByText('0 USDC')).toBeInTheDocument();
  });
});
