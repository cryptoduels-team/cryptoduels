/**
 * EscrowCard tests — hasEscrow contract + render shape.
 *
 * Component decides lock state via `hasEscrow = isPositiveUSDC(escrowBalance)`
 * — a numeric zero comparison (string-safe BigInt) that treats any zero
 * representation ('0', '0.00', '0.000000') as no-escrow. This is robust to
 * whatever a future on-chain escrow hook emits via formatUnits/formatUSDC,
 * unlike the previous equality against the single '0.00' sentinel (engram
 * #1753). Tests pin both the zero states and non-zero activation.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EscrowCard } from '@/wallet/balance/EscrowCard';

describe('EscrowCard', () => {
  it('EC.1 — renders the escrowBalance value passed via prop', () => {
    render(<EscrowCard escrowBalance="0.00" />);
    expect(screen.getByText('0.00')).toBeInTheDocument();
  });

  it('EC.2 — shows "En escrow" eyebrow label (UX context)', () => {
    render(<EscrowCard escrowBalance="0.00" />);
    expect(screen.getByText('En escrow')).toBeInTheDocument();
  });

  it('EC.3 — shows USDC currency label', () => {
    render(<EscrowCard escrowBalance="0.00" />);
    expect(screen.getByText('USDC')).toBeInTheDocument();
  });

  it('EC.4 — hasEscrow=false for "0.00" → lock state is inactive (current contract)', () => {
    // Closes R3 cross-model MEDIUM (75%): query via semantic data-state attribute
    // instead of Tailwind className (which couples tests to design tokens). The
    // EscrowCard exposes data-state on the lock wrapper for stable test targeting.
    const { getByTestId } = render(<EscrowCard escrowBalance="0.00" />);
    const lockState = getByTestId('escrow-lock-state');
    expect(lockState).toHaveAttribute('data-state', 'inactive');
  });

  it('EC.5 — hasEscrow=true for "5.00" → lock state switches to active (future state)', () => {
    // Future state contract: when escrow is implemented on-chain and a non-zero
    // amount is locked, the lock state switches to 'active' (visually rendered
    // as warning color, but the contract is the semantic state, not the styling).
    const { getByTestId } = render(<EscrowCard escrowBalance="5.00" />);
    const lockState = getByTestId('escrow-lock-state');
    expect(lockState).toHaveAttribute('data-state', 'active');
  });

  it('EC.5b — zero-like strings other than "0.00" are still inactive (engram #1753)', () => {
    // hasEscrow uses a numeric zero comparison (isPositiveUSDC), NOT equality
    // against the single "0.00" sentinel. When a real escrow hook lands and
    // formatUnits/formatUSDC produce "0" or "0.000000" for an empty escrow, the
    // lock must stay inactive — a false-positive lock would tell the user their
    // funds are locked when they are not.
    for (const zero of ['0', '0.000000', '0.0']) {
      const { getByTestId, unmount } = render(<EscrowCard escrowBalance={zero} />);
      expect(getByTestId('escrow-lock-state')).toHaveAttribute('data-state', 'inactive');
      unmount();
    }
  });

  it('EC.5c — non-zero strings without 2-decimal format are active (e.g. "5", "0.5")', () => {
    for (const nonZero of ['5', '0.5', '1234.56']) {
      const { getByTestId, unmount } = render(<EscrowCard escrowBalance={nonZero} />);
      expect(getByTestId('escrow-lock-state')).toHaveAttribute('data-state', 'active');
      unmount();
    }
  });

  it('EC.5d — lock state exposes an accessible label, not color alone (WCAG 1.4.1)', () => {
    // Screen-reader users cannot perceive the warning/muted color difference,
    // so the locked/unlocked state must also be conveyed via an accessible name.
    const { getByTestId, getByRole, rerender } = render(<EscrowCard escrowBalance="0.00" />);
    // role="img" makes the aria-label an honored accessible name in real ATs
    // (aria-label on a roleless span is a no-op per the ARIA spec).
    expect(getByTestId('escrow-lock-state')).toHaveAttribute('role', 'img');
    expect(getByRole('img', { name: 'Sin fondos en escrow' })).toBeInTheDocument();
    rerender(<EscrowCard escrowBalance="5.00" />);
    expect(getByRole('img', { name: 'Fondos bloqueados en escrow' })).toBeInTheDocument();
  });

  it('EC.6 — no decorative Info icon (U11: the label names the figure, icon did nothing)', () => {
    const { container } = render(<EscrowCard escrowBalance="0.00" />);
    // U11 removal: the trailing InfoIcon had no tooltip/handler/explanation —
    // decoration. The only icon left is the functional lock state.
    expect(container.querySelector('svg[aria-hidden="true"]')).toBeFalsy();
    expect(container.querySelector('[data-testid="escrow-lock-state"]')).toBeTruthy();
  });
});
