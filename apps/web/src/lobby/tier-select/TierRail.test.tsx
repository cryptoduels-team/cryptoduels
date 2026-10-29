/**
 * TierRail — horizontal rail of six tier cards, each equally wide.
 *
 * Replaces TierGrid's 2-column grid with a single-row flex rail (frame 01 spec).
 * Preserves the same props and selection/disabled semantics.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { MockTier } from '@/lobby/data/lobby-types';
import { TierRail } from '@/lobby/tier-select/TierRail';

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
  { id: 4, amount: '25.00', prizePool: '48.50', fee: '1.50', feeLabel: '3% comisión', feeBps: 300 },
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

describe('TierRail — render contract', () => {
  it('TR.1 — renders six equally-wide tier cards in a horizontal rail', () => {
    render(<TierRail tiers={SIX_TIERS} selectedTierId={null} onSelectTier={() => {}} />);
    const group = screen.getByRole('radiogroup', { name: /tarifa de entrada/i });
    expect(group.querySelectorAll('[role="radio"]')).toHaveLength(6);
  });

  it('TR.2 — radiogroup labelled "Selecciona tu tarifa de entrada"', () => {
    render(<TierRail tiers={SIX_TIERS} selectedTierId={null} onSelectTier={() => {}} />);
    expect(
      screen.getByRole('radiogroup', { name: 'Selecciona tu tarifa de entrada' }),
    ).toBeInTheDocument();
  });
});

describe('TierRail — selected state', () => {
  it('TR.3 — selected tier has aria-checked="true", others have "false"', () => {
    render(<TierRail tiers={SIX_TIERS} selectedTierId={3} onSelectTier={() => {}} />);
    const radios = screen.getAllByRole('radio');
    radios.forEach((r, i) => {
      const expected = i === 2 ? 'true' : 'false';
      expect(r).toHaveAttribute('aria-checked', expected);
    });
  });

  it('TR.4 — no selected tier: all radios have aria-checked="false"', () => {
    render(<TierRail tiers={SIX_TIERS} selectedTierId={null} onSelectTier={() => {}} />);
    screen.getAllByRole('radio').forEach((r) => {
      expect(r).toHaveAttribute('aria-checked', 'false');
    });
  });
});

describe('TierRail — disabled tiers', () => {
  it('TR.5 — tiers 4,5,6 disabled via disabledTierIds', () => {
    render(
      <TierRail
        tiers={SIX_TIERS}
        selectedTierId={null}
        onSelectTier={() => {}}
        disabledTierIds={new Set([4, 5, 6])}
      />,
    );
    const radios = screen.getAllByRole('radio');
    expect(radios[3]).toHaveAttribute('aria-disabled', 'true');
    expect(radios[4]).toHaveAttribute('aria-disabled', 'true');
    expect(radios[5]).toHaveAttribute('aria-disabled', 'true');
    expect(radios[0]).not.toHaveAttribute('aria-disabled', 'true');
    expect(radios[1]).not.toHaveAttribute('aria-disabled', 'true');
    expect(radios[2]).not.toHaveAttribute('aria-disabled', 'true');
  });
});

describe('TierRail — selection propagation', () => {
  it('TR.6 — clicking a tier invokes onSelectTier with that tier.id', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<TierRail tiers={SIX_TIERS} selectedTierId={null} onSelectTier={onSelect} />);
    const radios = screen.getAllByRole('radio');
    await user.click(radios[4]);
    expect(onSelect).toHaveBeenCalledWith(5);
  });
});
