import { InfoIcon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';

interface StatsCardProps {
  /** Number of duels played this period */
  duelsToday?: number;
  /** Total games won */
  wins?: number;
  /** Total games lost */
  losses?: number;
  /** Current tier label */
  tier?: string;
  className?: string;
}

/**
 * Stats panel shown alongside balance cards on wallet overview.
 *
 * Matches Frame 07 geometry: gap 14, padding 24, r-lg (rounded-xl),
 * background-surface card with line border.
 */
export function StatsCard({ duelsToday, wins, losses, tier, className }: StatsCardProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3.5 rounded-xl border border-line bg-background-surface p-6',
        className,
      )}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-display text-[18px] font-semibold text-foreground">Estadísticas</h2>
        <InfoIcon size={16} weight="light" className="text-text-muted" aria-hidden="true" />
      </div>

      <dl className="grid grid-cols-2 gap-y-3 gap-x-6">
        {tier !== undefined && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">
              Rango
            </dt>
            <dd className="font-display text-[18px] font-semibold text-foreground">{tier}</dd>
          </div>
        )}

        {duelsToday !== undefined && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">
              Duelos hoy
            </dt>
            <dd className="font-mono text-[18px] font-semibold tabular-nums text-foreground">
              {duelsToday}
            </dd>
          </div>
        )}

        {wins !== undefined && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">
              Victorias
            </dt>
            <dd className="font-mono text-[18px] font-semibold tabular-nums text-win">{wins}</dd>
          </div>
        )}

        {losses !== undefined && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">
              Derrotas
            </dt>
            <dd className="font-mono text-[18px] font-semibold tabular-nums text-loss">{losses}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}
