/**
 * Stat cards for the history screen — 4 cards matching frame 10 geometry.
 *
 * Frame 10 card layout (vertical, gap 4, padding [14, 18]):
 * - Label: 8.5 px, muted
 * - Value: 22 px, 500 weight, primary (or win green for positive net)
 * - Sublabel: 9.5 px, muted
 *
 * Fill = background-surface, stroke = line, radius = r-md.
 * Handoff §4.4: radio 10 px → rounded-md (Tailwind default 10px).
 */

import type { HistoryStats } from '@/history/data/types';

interface StatCardProps {
  label: string;
  value: string;
  sublabel: string;
  /** When truthy, the value text uses the win accent color. */
  accent?: boolean;
}

function StatCard({ label, value, sublabel, accent }: StatCardProps) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-line bg-surface px-[18px] py-3.5">
      <span className="font-body text-[8.5px] font-normal uppercase tracking-[0.08em] text-text-muted">
        {label}
      </span>
      <span
        className={
          accent
            ? 'font-mono text-[22px] font-medium tabular-nums text-win'
            : 'font-mono text-[22px] font-medium tabular-nums text-foreground'
        }
      >
        {value}
      </span>
      <span className="font-body text-[9.5px] font-normal text-text-muted">{sublabel}</span>
    </div>
  );
}

interface StatsRowProps {
  stats: HistoryStats;
}

export function StatsRow({ stats }: StatsRowProps) {
  // Derive the volume value from the raw stats (S5: never invent numbers).
  // The + only highlights a positive net; direction itself lives on NETO.
  const volumeValue =
    stats.volumeNet && stats.volumeNet > 0 ? `+${stats.volumeUsdc}` : stats.volumeUsdc;

  const netLabel = stats.volumeNet
    ? stats.volumeNet > 0
      ? `+${stats.volumeNet.toFixed(2)} USDC`
      : `${stats.volumeNet.toFixed(2)} USDC`
    : '0,00 USDC';

  return (
    <section className="grid grid-cols-4 gap-3" aria-label="Estadísticas de duelos">
      <StatCard label="DUELOS" value={String(stats.totalDuels)} sublabel="últimos 30 días" />
      <StatCard
        label="Tasa de victorias"
        value={stats.winRate}
        sublabel={`${stats.wins} ganados`}
        accent
      />
      <StatCard label="VOLUMEN" value={volumeValue} sublabel="USDC movidos" />
      <StatCard label="NETO" value={netLabel} sublabel="USDC" accent />
    </section>
  );
}
