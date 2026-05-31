/**
 * TierCard tests — radio-style button for tier selection. Pure presentational.
 * Coverage: render fields (amount/prizePool/feeLabel), aria-checked from
 * isSelected, onClick wiring, inline-style fork for selected variant.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { MockTier } from '@/lobby/data/lobby-types';
import { TierCard } from '@/lobby/tier-select/TierCard';

const TIER: MockTier = {
  id: 1,
  amount: '10',
  prizePool: '19.20 USDC',
  fee: '0.80',
  feeLabel: 'Fee: 0.80 USDC',
  feeBps: 400,
};

describe('TierCard — render contract', () => {
  it('TC.1 — renders amount, prizePool, feeLabel from tier prop', () => {
    render(<TierCard tier={TIER} isSelected={false} onClick={() => {}} />);
    expect(screen.getByText('10')).toBeInTheDocument();
    expect(screen.getByText('Ganar 19.20 USDC')).toBeInTheDocument();
    expect(screen.getByText('Fee: 0.80 USDC')).toBeInTheDocument();
    expect(screen.getByText('USDC')).toBeInTheDocument();
  });

  it('TC.2 — role=radio with aria-checked reflecting isSelected prop', () => {
    const { rerender } = render(<TierCard tier={TIER} isSelected={false} onClick={() => {}} />);
    expect(screen.getByRole('radio')).toHaveAttribute('aria-checked', 'false');
    rerender(<TierCard tier={TIER} isSelected onClick={() => {}} />);
    expect(screen.getByRole('radio')).toHaveAttribute('aria-checked', 'true');
  });
});

describe('TierCard — variant fork (selected vs unselected)', () => {
  it('TC.3 — isSelected=true: inline style sets borderColor and backgroundColor accent tokens', () => {
    render(<TierCard tier={TIER} isSelected onClick={() => {}} />);
    const radio = screen.getByRole('radio') as HTMLElement;
    // jsdom's getComputedStyle does NOT resolve CSS variables, so toHaveStyle
    // fails on `var(--accent)`. Read the inline style attribute directly via
    // element.style which preserves the raw value as-written.
    expect(radio.style.borderColor).toBe('var(--accent)');
    expect(radio.style.backgroundColor).toBe('var(--accent-bg-faint)');
  });

  it('TC.4 — isSelected=false: no inline style override (border/background controlled by className)', () => {
    render(<TierCard tier={TIER} isSelected={false} onClick={() => {}} />);
    const radio = screen.getByRole('radio') as HTMLElement;
    // The selected style block is absent: no inline borderColor / backgroundColor.
    expect(radio.style.borderColor).toBe('');
    expect(radio.style.backgroundColor).toBe('');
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
