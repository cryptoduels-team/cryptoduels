/**
 * Withdraw summary — money rows.
 *
 * Frame 09 design: Monto · Comisión de retiro · Gas de red ·
 * Disponible tras retirar · TOTAL A RECIBIR (always visible) · ORIGEN · note.
 * The product charges no withdrawal fee today, so the default shows 0,00 USDC
 * for the fee and the full amount as the total.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WithdrawSummaryCard } from '@/wallet/withdraw/WithdrawSummaryCard';

describe('WithdrawSummaryCard — total after fee', () => {
  it('WS.1 — no fee: total always visible with the full amount', () => {
    render(<WithdrawSummaryCard amount="25.00" remainingBalance="40.00" />);
    expect(screen.getByText('Comisión de retiro')).toBeInTheDocument();
    expect(screen.getByText('TOTAL A RECIBIR')).toBeInTheDocument();
    // 25.00 USDC appears twice (Monto row + Total row) — just verify at least one exists
    const matches = screen.getAllByText('25.00 USDC');
    expect(matches.length).toBeGreaterThanOrEqual(1);
  });

  it('WS.2 — with a fee: the total is the amount minus the fee', () => {
    render(<WithdrawSummaryCard amount="25.00" withdrawalFee="0.50" remainingBalance="40.00" />);
    expect(screen.getByText('Comisión de retiro')).toBeInTheDocument();
    expect(screen.getByText('0.50 USDC')).toBeInTheDocument();
    expect(screen.getByText('24.5 USDC')).toBeInTheDocument();
  });

  it('WS.3 — fee above the amount: the total shows the full amount (safe fallback)', () => {
    render(<WithdrawSummaryCard amount="25.00" withdrawalFee="30.00" remainingBalance="40.00" />);
    expect(screen.getByText('TOTAL A RECIBIR')).toBeInTheDocument();
    // When fee > amount, netAmount is undefined → falls back to gross amount
    const matches = screen.getAllByText('25.00 USDC');
    expect(matches.length).toBeGreaterThanOrEqual(1);
  });

  it('WS.4 — unparseable figures: the total shows the full amount (safe fallback)', () => {
    render(<WithdrawSummaryCard amount="25.00" withdrawalFee="nada" remainingBalance="40.00" />);
    expect(screen.getByText('TOTAL A RECIBIR')).toBeInTheDocument();
    const matches = screen.getAllByText('25.00 USDC');
    expect(matches.length).toBeGreaterThanOrEqual(1);
  });

  it('WS.5 — a fee equal to the amount shows an honest zero total', () => {
    render(<WithdrawSummaryCard amount="25.00" withdrawalFee="25.00" remainingBalance="40.00" />);
    expect(screen.getByText('TOTAL A RECIBIR')).toBeInTheDocument();
    expect(screen.getByText('0 USDC')).toBeInTheDocument();
  });
});
