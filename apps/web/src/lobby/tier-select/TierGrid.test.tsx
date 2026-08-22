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
  {
    id: 1,
    amount: '10',
    prizePool: '19.20 USDC',
    fee: '0.80',
    feeLabel: 'Fee: 0.80 USDC',
    feeBps: 400,
  },
  {
    id: 2,
    amount: '25',
    prizePool: '48.00 USDC',
    fee: '2.00',
    feeLabel: 'Fee: 2.00 USDC',
    feeBps: 400,
  },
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

describe('TierGrid — disabledTierIds prop', () => {
  // Use 6-tier list to mirror production so ids 4/5/6 can be disabled.
  const SIX_TIERS: readonly MockTier[] = [
    { id: 1, amount: '1.00', prizePool: '1.90', fee: '0.10', feeLabel: '5% comisión', feeBps: 500 },
    { id: 2, amount: '5.00', prizePool: '9.60', fee: '0.40', feeLabel: '4% comisión', feeBps: 400 },
    {
      id: 3,
      amount: '10.00',
      prizePool: '19.30',
      fee: '0.70',
      feeLabel: '3.5% comisión',
      feeBps: 350,
    },
    {
      id: 4,
      amount: '25.00',
      prizePool: '48.50',
      fee: '1.50',
      feeLabel: '3% comisión',
      feeBps: 300,
    },
    {
      id: 5,
      amount: '50.00',
      prizePool: '97.50',
      fee: '2.50',
      feeLabel: '2.5% comisión',
      feeBps: 250,
    },
    {
      id: 6,
      amount: '100.00',
      prizePool: '196.00',
      fee: '4.00',
      feeLabel: '2% comisión',
      feeBps: 200,
    },
  ];

  it('TG.5 — disabledTierIds={4,5,6}: those TierCards have aria-disabled="true"', () => {
    render(
      <TierGrid
        tiers={SIX_TIERS}
        selectedTierId={null}
        onSelectTier={() => {}}
        disabledTierIds={new Set([4, 5, 6])}
      />,
    );
    const radios = screen.getAllByRole('radio');
    // Tiers 1-3 (indices 0-2) should NOT be aria-disabled
    expect(radios[0]).not.toHaveAttribute('aria-disabled', 'true');
    expect(radios[1]).not.toHaveAttribute('aria-disabled', 'true');
    expect(radios[2]).not.toHaveAttribute('aria-disabled', 'true');
    // Tiers 4-6 (indices 3-5) should be aria-disabled
    expect(radios[3]).toHaveAttribute('aria-disabled', 'true');
    expect(radios[4]).toHaveAttribute('aria-disabled', 'true');
    expect(radios[5]).toHaveAttribute('aria-disabled', 'true');
  });

  it('TG.6 — no disabledTierIds (undefined): all TierCards are enabled (no aria-disabled)', () => {
    render(<TierGrid tiers={SIX_TIERS} selectedTierId={null} onSelectTier={() => {}} />);
    const radios = screen.getAllByRole('radio');
    radios.forEach((r) => {
      expect(r).not.toHaveAttribute('aria-disabled', 'true');
    });
  });
});
