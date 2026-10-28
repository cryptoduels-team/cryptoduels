import { InfoIcon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';

interface StatsCardProps {
  /** Total games won (past period) */
  wins?: number;
  /** Win rate as a percentage string (e.g. "67%") */
  winRate?: string;
  /** Total trading volume in USDC */
  volume?: string;
  /** Total platform fees paid in USDC */
  fees?: string;
  /** Number of duels played this period (legacy, kept for compat) */
  duelsToday?: number;
  /** Total games lost (legacy, kept for compat) */
  losses?: number;
  /** Current tier label (legacy, kept for compat) */
  tier?: string;
  className?: string;
}

/**
 * Stats panel shown alongside balance cards on wallet overview.
 *
 * Matches Frame 07 geometry: gap 14, padding 24, r-lg (rounded-xl),
 * background-surface card with line border.
 */
export function StatsCard({
  wins,
  winRate,
  volume,
  fees,
  duelsToday,
  losses,
  tier,
  className,
}: StatsCardProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3.5 rounded-xl border border-line bg-background-surface p-6',
        className,
      )}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-display text-[18px] font-semibold text-foreground">Últimos 30 días</h2>
        <InfoIcon size={16} weight="light" className="text-text-muted" aria-hidden="true" />
      </div>

      <dl className="grid grid-cols-2 gap-y-3 gap-x-6">
        {wins !== undefined && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">
              Ganadas
            </dt>
            <dd className="font-mono text-[18px] font-semibold tabular-nums text-win">{wins}</dd>
          </div>
        )}

        {winRate !== undefined && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">
              Tasa de victorias
            </dt>
            <dd className="font-mono text-[18px] font-semibold tabular-nums text-foreground">
              {winRate}
            </dd>
          </div>
        )}

        {volume !== undefined && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">
              Volumen
            </dt>
            <dd className="font-mono text-[18px] font-semibold tabular-nums text-foreground">
              {volume}
            </dd>
          </div>
        )}

        {fees !== undefined && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">
              Comisiones
            </dt>
            <dd className="font-mono text-[18px] font-semibold tabular-nums text-foreground">
              {fees}
            </dd>
          </div>
        )}

        {/* Legacy rows — render only when no new-row props are provided */}
        {wins === undefined && duelsToday !== undefined && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">
              Duelos hoy
            </dt>
            <dd className="font-mono text-[18px] font-semibold tabular-nums text-foreground">
              {duelsToday}
            </dd>
          </div>
        )}

        {wins === undefined && losses !== undefined && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">
              Derrotas
            </dt>
            <dd className="font-mono text-[18px] font-semibold tabular-nums text-loss">{losses}</dd>
          </div>
        )}

        {wins === undefined && tier !== undefined && (
          <div className="flex flex-col gap-0.5">
            <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">
              Rango
            </dt>
            <dd className="font-display text-[18px] font-semibold text-foreground">{tier}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}
