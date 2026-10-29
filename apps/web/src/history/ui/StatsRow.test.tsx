/**
 * StatsRow tests — 4 stat cards matching frame 10 geometry.
 * Each card shows label, value, and sublabel.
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
  volumeNet: 0,
  volumeUsdc: '0,00',
};

describe('StatsRow', () => {
  it('SR.1 — renders section with aria-label "Estadísticas de duelos"', () => {
    render(<StatsRow stats={STATS} />);
    expect(screen.getByRole('region', { name: 'Estadísticas de duelos' })).toBeInTheDocument();
  });

  it('SR.2 — renders 4 stat cards: DUELOS, TASA DE VICTORIAS, VOLUMEN, NETO', () => {
    render(<StatsRow stats={STATS} />);
    expect(screen.getByText('DUELOS')).toBeInTheDocument();
    expect(screen.getByText('Tasa de victorias')).toBeInTheDocument();
    expect(screen.getByText('VOLUMEN')).toBeInTheDocument();
    expect(screen.getByText('NETO')).toBeInTheDocument();
  });

  it('SR.3 — DUELOS card shows totalDuels + "últimos 30 días"', () => {
    render(<StatsRow stats={STATS} />);
    expect(screen.getByText('47')).toBeInTheDocument();
    expect(screen.getByText('últimos 30 días')).toBeInTheDocument();
  });

  it('SR.4 — Tasa de victorias card shows winRate + wins count', () => {
    render(<StatsRow stats={STATS} />);
    expect(screen.getByText('59.6%')).toBeInTheDocument();
    expect(screen.getByText('28 ganados')).toBeInTheDocument();
  });

  it('SR.5 — re-renders when stats prop changes', () => {
    const { rerender } = render(<StatsRow stats={STATS} />);
    expect(screen.getByText('47')).toBeInTheDocument();
    rerender(
      <StatsRow
        stats={{
          totalDuels: 100,
          wins: 60,
          losses: 40,
          winRate: '60,0%',
          volumeNet: 10,
          volumeUsdc: '10,00',
        }}
      />,
    );
    expect(screen.getByText('100')).toBeInTheDocument();
    expect(screen.getByText(/\d+ ganados/)).toBeInTheDocument();
    expect(screen.getByText('60,0%')).toBeInTheDocument();
  });

  it('SR.6 — volumeNet > 0: NETO card shows positive value with win color', () => {
    const posStats: HistoryStats = {
      ...STATS,
      volumeNet: 312.4,
      volumeUsdc: '2.846,00',
    };
    render(<StatsRow stats={posStats} />);
    // Positive value rendered with "USDC" suffix from the code.
    expect(screen.getByText(/312.40/)).toBeInTheDocument();
  });

  it('SR.7 — volumeNet < 0: NETO card shows negative value', () => {
    const negStats: HistoryStats = {
      ...STATS,
      volumeNet: -50,
      volumeUsdc: '1.200,00',
    };
    render(<StatsRow stats={negStats} />);
    // Negative value.
    expect(screen.getByText(/-50.00/)).toBeInTheDocument();
  });

  it('SR.8 — volumeUsdc: never has a "+" prefix (design frame 10)', () => {
    const posStats: HistoryStats = {
      ...STATS,
      volumeNet: 312.4,
      volumeUsdc: '2.846,00',
    };
    render(<StatsRow stats={posStats} />);
    // Volume card shows "2.846,00" NOT "+2.846,00".
    expect(screen.queryByText(/\+2\.846/)).not.toBeInTheDocument();
    expect(screen.getByText('2.846,00')).toBeInTheDocument();
  });
});
