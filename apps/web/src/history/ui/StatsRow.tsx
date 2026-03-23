import type { HistoryStats } from '@/history/data/types';

interface StatsRowProps {
  stats: HistoryStats;
}

export function StatsRow({ stats }: StatsRowProps) {
  return (
    <div
      className="flex items-center gap-0 font-mono text-[15px]"
      role="region"
      aria-label="Estadísticas de duelos"
    >
      {/* Total duels */}
      <span className="font-bold text-foreground pr-4">
        {stats.totalDuels} Duelos
      </span>

      {/* Divider */}
      <span className="h-5 w-px bg-border-bright shrink-0" aria-hidden="true" />

      {/* W–L record */}
      <span className="flex items-center gap-1 px-4">
        <span className="font-bold text-accent">{stats.wins}W</span>
        <span className="text-text-dimmed">–</span>
        <span className="font-bold text-danger">{stats.losses}L</span>
      </span>

      {/* Divider */}
      <span className="h-5 w-px bg-border-bright shrink-0" aria-hidden="true" />

      {/* Win rate */}
      <span className="font-semibold text-accent pl-4">
        Win Rate: {stats.winRate}
      </span>
    </div>
  );
}
