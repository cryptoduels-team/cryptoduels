/**
 * QuickAmountPills tests — selected matching + onSelect contract + ARIA.
 *
 * The double-match `selected === amountStr || selected === String(amount)` is
 * intentional: AmountInput accepts both "50" and "50.00" formats (via the
 * isValidAmountInput regex). A user who typed "50" and then clicks the 50
 * pill must see it marked pressed. Both branches are tested explicitly.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { QuickAmountPills } from '@/wallet/ui/QuickAmountPills';

const AMOUNTS = [10, 25, 50, 100, 250] as const;

describe('QuickAmountPills', () => {
  it('QP.1 — renders one button per amount', () => {
    render(<QuickAmountPills amounts={AMOUNTS} selected="" onSelect={() => {}} />);

    expect(screen.getAllByRole('button')).toHaveLength(AMOUNTS.length);
  });

  it('QP.2 — renders each amount label as button text', () => {
    render(<QuickAmountPills amounts={AMOUNTS} selected="" onSelect={() => {}} />);

    for (const amount of AMOUNTS) {
      expect(
        screen.getByRole('button', { name: `Seleccionar ${amount} USDC` }),
      ).toBeInTheDocument();
    }
  });

  it('QP.3 — selected matches the "X.00" decimal form (primary branch)', () => {
    render(<QuickAmountPills amounts={AMOUNTS} selected="50.00" onSelect={() => {}} />);

    const button = screen.getByRole('button', { name: 'Seleccionar 50 USDC' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
  });

  it('QP.4 — selected matches the "X" integer-string form (fallback branch)', () => {
    // Real-world case: user typed "50" into AmountInput (valid per amount-validator),
    // then clicks the 50 pill. Without the String(amount) fallback, the pill would
    // appear unselected even though selected === "50" semantically equals 50.
    render(<QuickAmountPills amounts={AMOUNTS} selected="50" onSelect={() => {}} />);

    const button = screen.getByRole('button', { name: 'Seleccionar 50 USDC' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
  });

  it('QP.5 — no pill is pressed when selected matches none of the amounts', () => {
    render(<QuickAmountPills amounts={AMOUNTS} selected="37.50" onSelect={() => {}} />);

    for (const button of screen.getAllByRole('button')) {
      expect(button).toHaveAttribute('aria-pressed', 'false');
    }
  });

  it('QP.6 — empty selected leaves all pills unpressed', () => {
    render(<QuickAmountPills amounts={AMOUNTS} selected="" onSelect={() => {}} />);

    for (const button of screen.getAllByRole('button')) {
      expect(button).toHaveAttribute('aria-pressed', 'false');
    }
  });

  it('QP.7 — onSelect is called with the "X.00" amountStr on click', () => {
    const onSelect = vi.fn();
    render(<QuickAmountPills amounts={AMOUNTS} selected="" onSelect={onSelect} />);

    fireEvent.click(screen.getByRole('button', { name: 'Seleccionar 100 USDC' }));

    // Contract: callers always receive the canonical "X.00" form (not the raw number).
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('100.00');
  });

  it('QP.8 — each pill carries an accessible label naming the amount and currency', () => {
    render(<QuickAmountPills amounts={[25] as const} selected="" onSelect={() => {}} />);

    expect(screen.getByLabelText('Seleccionar 25 USDC')).toBeInTheDocument();
  });

  it('QP.9 — fieldset has aria-label "Montos rápidos" for screen readers', () => {
    render(<QuickAmountPills amounts={AMOUNTS} selected="" onSelect={() => {}} />);

    expect(screen.getByRole('group', { name: 'Montos rápidos' })).toBeInTheDocument();
  });

  it('QP.11 — disabled pills ignore clicks (mid-flight guard)', () => {
    const onSelect = vi.fn();
    render(<QuickAmountPills amounts={AMOUNTS} selected="" onSelect={onSelect} disabled />);

    const pill = screen.getByRole('button', { name: 'Seleccionar 10 USDC' });
    expect(pill).toBeDisabled();
    fireEvent.click(pill);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('QP.10 — only one pill is pressed at a time when selected matches exactly one amount', () => {
    render(<QuickAmountPills amounts={AMOUNTS} selected="25.00" onSelect={() => {}} />);

    const pressed = screen
      .getAllByRole('button')
      .filter((b) => b.getAttribute('aria-pressed') === 'true');
    expect(pressed).toHaveLength(1);
  });
});
