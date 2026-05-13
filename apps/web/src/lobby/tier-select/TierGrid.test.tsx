/**
 * TierGrid tests — radiogroup wrapper that renders one TierCard per tier and
 * delegates the selection callback with the tier id.
 */

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { MockTier } from '@/lobby/data/lobby-types';
import { TierGrid } from '@/lobby/tier-select/TierGrid';

const TIERS: readonly MockTier[] = [
  { id: 1, amount: '10', prizePool: '19.20 USDC', fee: '0.80', feeLabel: 'Fee: 0.80 USDC', feeBps: 400 },
  { id: 2, amount: '25', prizePool: '48.00 USDC', fee: '2.00', feeLabel: 'Fee: 2.00 USDC', feeBps: 400 },
];

describe('TierGrid — radiogroup contract', () => {
  it('TG.1 — renders a radiogroup labelled "Selecciona tu tarifa de entrada"', () => {
    render(<TierGrid tiers={TIERS} selectedTierId={null} onSelectTier={() => {}} />);
    expect(
      screen.getByRole('radiogroup', { name: 'Selecciona tu tarifa de entrada' }),
    ).toBeInTheDocument();
  });

  it('TG.2 — renders one TierCard per tier in the input array', () => {
    render(<TierGrid tiers={TIERS} selectedTierId={null} onSelectTier={() => {}} />);
    const group = screen.getByRole('radiogroup');
    expect(within(group).getAllByRole('radio')).toHaveLength(2);
  });
});

describe('TierGrid — selection propagation', () => {
  it('TG.3 — selectedTierId matches a tier id: that radio is aria-checked, others are not', () => {
    render(<TierGrid tiers={TIERS} selectedTierId={2} onSelectTier={() => {}} />);
    const radios = screen.getAllByRole('radio');
    expect(radios[0]).toHaveAttribute('aria-checked', 'false');
    expect(radios[1]).toHaveAttribute('aria-checked', 'true');
  });

  it('TG.4 — clicking a tier invokes onSelectTier with that tier.id', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<TierGrid tiers={TIERS} selectedTierId={null} onSelectTier={onSelect} />);
    const radios = screen.getAllByRole('radio');
    await user.click(radios[1]);
    expect(onSelect).toHaveBeenCalledWith(2);
  });
});
