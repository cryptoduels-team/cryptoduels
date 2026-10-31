/**
 * StatsRow tests — render the totalDuels / wins / losses / winRate from the
 * `stats` prop. Pure presentational.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { HistoryStats } from '@/history/data/types';
import { StatsRow } from '@/history/ui/StatsRow';

const STATS: HistoryStats = {
  totalDuels: 47,
  wins: 28,
  losses: 19,
  winRate: '59.6%',
};

describe('StatsRow', () => {
  it('SR.1 — renders section with aria-label "Estadísticas de duelos"', () => {
    render(<StatsRow stats={STATS} />);
    expect(screen.getByRole('region', { name: 'Estadísticas de duelos' })).toBeInTheDocument();
  });

  it('SR.2 — renders totalDuels, wins, losses, winRate from the stats prop', () => {
    render(<StatsRow stats={STATS} />);
    expect(screen.getByText('47 Duelos')).toBeInTheDocument();
    expect(screen.getByText('28W')).toBeInTheDocument();
    expect(screen.getByText('19L')).toBeInTheDocument();
    expect(screen.getByText('% victorias: 59.6%')).toBeInTheDocument();
  });

  it('SR.3 — re-renders when stats prop changes', () => {
    const { rerender } = render(<StatsRow stats={STATS} />);
    expect(screen.getByText('47 Duelos')).toBeInTheDocument();
    rerender(<StatsRow stats={{ totalDuels: 100, wins: 60, losses: 40, winRate: '60.0%' }} />);
    expect(screen.getByText('100 Duelos')).toBeInTheDocument();
    expect(screen.getByText('60.0%', { exact: false })).toBeInTheDocument();
  });
});
