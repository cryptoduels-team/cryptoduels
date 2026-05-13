/**
 * EscrowCard tests — hasEscrow contract + render shape.
 *
 * Component decides icon styling via `hasEscrow = escrowBalance !== '0.00'`.
 * The magic string '0.00' is the CURRENT contract (deferred MVP — escrow not
 * implemented on-chain yet; all 4 callers hardcode '0.00'). When the escrow
 * feature lands and BigInt formatUnits produces other zero-like strings
 * (e.g., '0.000000'), this contract MUST be revisited (root-cause fix:
 * change to numeric comparison). Tests pin BOTH the current state AND the
 * deferred-feature trigger point.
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

  it('EC.4 — hasEscrow=false for "0.00" → lock icon uses muted color (current contract)', () => {
    const { container } = render(<EscrowCard escrowBalance="0.00" />);
    // No svg in the document should carry the `text-warning` class when balance is
    // "0.00" — only the lock icon's color varies; the Info icon is always muted.
    expect(container.querySelector('svg.text-warning')).toBeNull();
  });

  it('EC.5 — hasEscrow=true for "5.00" → lock icon switches to warning color (future state)', () => {
    // Future state contract: when escrow is implemented on-chain and a non-zero
    // amount is locked, the LOCK icon switches to warning color. The Info icon
    // (decorative trailing element) is always muted, so we assert the warning
    // class APPEARS exactly once (the lock), not that muted vanishes.
    const { container } = render(<EscrowCard escrowBalance="5.00" />);
    const warningIcons = container.querySelectorAll('svg.text-warning');
    expect(warningIcons.length).toBe(1);
  });

  it('EC.6 — Info icon is aria-hidden (decorative, not screen-reader content)', () => {
    const { container } = render(<EscrowCard escrowBalance="0.00" />);
    // The Info icon is decoration; screen readers should skip it. We assert
    // aria-hidden on any SVG to pin the accessibility decision.
    const decorativeIcons = container.querySelectorAll('svg[aria-hidden="true"]');
    expect(decorativeIcons.length).toBeGreaterThan(0);
  });
});
