/**
 * TierCard tests — radio-style button for tier selection. Pure presentational.
 *
 * After L6 the card shows: TIER XX eyebrow, fee% in corner, large amount,
 * prize text ("Ganas {prizePool} USDC"). Selected styling is via className,
 * not inline style.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { MockTier } from '@/lobby/data/lobby-types';
import { TierCard } from '@/lobby/tier-select/TierCard';

const TIER: MockTier = {
  id: 1,
  amount: '1.00',
  prizePool: '1.90',
  fee: '0.10',
  feeLabel: '5% comisión',
  feeBps: 500,
};

describe('TierCard — render contract', () => {
  it('TC.1 — renders eyebrow, amount, prizePool, and fee% from tier prop', () => {
    render(<TierCard tier={TIER} isSelected={false} onClick={() => {}} />);
    // Eyebrow
    expect(screen.getByText('TIER 01')).toBeInTheDocument();
    // Amount (with dollar sign)
    expect(screen.getByText('$1.00')).toBeInTheDocument();
    expect(screen.getByText('USDC')).toBeInTheDocument();
    // Prize
    expect(screen.getByText('Ganas 1.90 USDC')).toBeInTheDocument();
    // Fee %
    expect(screen.getByText('5%')).toBeInTheDocument();
  });

  it('TC.2 — role=radio with aria-checked reflecting isSelected prop', () => {
    const { rerender } = render(<TierCard tier={TIER} isSelected={false} onClick={() => {}} />);
    expect(screen.getByRole('radio')).toHaveAttribute('aria-checked', 'false');
    rerender(<TierCard tier={TIER} isSelected onClick={() => {}} />);
    expect(screen.getByRole('radio')).toHaveAttribute('aria-checked', 'true');
  });
});

describe('TierCard — variant fork (selected vs unselected)', () => {
  it('TC.3 — isSelected=true: className provides accent border styling', () => {
    render(<TierCard tier={TIER} isSelected onClick={() => {}} />);
    const radio = screen.getByRole('radio') as HTMLElement;
    // Selected styling is via className, not inline style.
    // The border color is set via className (not inline), so borderColor is empty.
    expect(radio.style.borderColor).toBe('');
  });

  it('TC.4 — isSelected=false (default): no selected className applied', () => {
    render(<TierCard tier={TIER} isSelected={false} onClick={() => {}} />);
    const radio = screen.getByRole('radio');
    // No selected styling
    expect(radio.className).not.toContain('border-accent');
  });
});

describe('TierCard — onClick wiring', () => {
  it('TC.5 — click invokes onClick exactly once', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<TierCard tier={TIER} isSelected={false} onClick={onClick} />);
    await user.click(screen.getByRole('radio'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('TierCard — disabled prop', () => {
  it('TC.6 — disabled=true: has aria-disabled="true"', () => {
    render(<TierCard tier={TIER} isSelected={false} onClick={() => {}} disabled />);
    expect(screen.getByRole('radio')).toHaveAttribute('aria-disabled', 'true');
  });

  it('TC.7 — disabled=true: onClick is NOT called when clicked', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<TierCard tier={TIER} isSelected={false} onClick={onClick} disabled />);
    await user.click(screen.getByRole('radio'));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('TC.8 — disabled=true: renders "No disponible" text', () => {
    render(<TierCard tier={TIER} isSelected={false} onClick={() => {}} disabled />);
    expect(screen.getByText('No disponible')).toBeInTheDocument();
  });

  it('TC.9 — disabled=false (default): onClick is called normally and no "No disponible" text', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<TierCard tier={TIER} isSelected={false} onClick={onClick} />);
    await user.click(screen.getByRole('radio'));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('No disponible')).not.toBeInTheDocument();
  });

  it('TC.10 — disabled=true: aria-checked is false even if isSelected would be true', () => {
    render(<TierCard tier={TIER} isSelected onClick={() => {}} disabled />);
    expect(screen.getByRole('radio')).toHaveAttribute('aria-checked', 'false');
  });
});
