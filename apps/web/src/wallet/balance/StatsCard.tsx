'use client';

import { InfoIcon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';

interface StatsCardProps {
  /** Total games won (past period) */
  wins?: number;
  /** Total games played in the period — enables the "X de Y" format */
  duels?: number;
  /** Win rate as a percentage string (e.g. "66,7%") */
  winRate?: string;
  /** Total trading volume in USDC */
  volume?: string;
  /** Total platform fees paid in USDC */
  fees?: string;
  className?: string;
}

/**
 * Stats panel — "Últimos 30 días" section.
 *
 * Matches Frame 07 geometry: gap 20, padding 24, r-xl card.
 * Shows four rows: Ganadas, Tasa de victorias, Volumen, Comisiones.
 * "Ganadas" renders as "X de Y" (e.g. "12 de 18") when both wins and duels
 * are provided; falls back to plain wins when only wins is given.
 */
export function StatsCard({ wins, duels, winRate, volume, fees, className }: StatsCardProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-5 rounded-xl border border-line bg-background-surface p-6',
        className,
      )}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-display text-[18px] font-semibold text-foreground">Últimos 30 días</h2>
        <InfoIcon size={16} weight="light" className="text-text-muted" aria-hidden="true" />
      </div>

      <div className="flex flex-col gap-3.5">
        {/* Ganadas — "X de Y" format when both wins and duels are given */}
        {wins !== undefined && (
          <div className="flex items-center justify-between">
            <span className="font-body text-[13px] text-text-secondary">Ganadas</span>
            {duels !== undefined ? (
              <span className="font-mono text-[13px] font-semibold tabular-nums text-win">
                {wins} de {duels}
              </span>
            ) : (
              <span className="font-mono text-[13px] font-semibold tabular-nums text-win">
                {wins}
              </span>
            )}
          </div>
        )}

        <div className="h-px bg-line" aria-hidden="true" />

        {/* Win rate */}
        {winRate !== undefined && (
          <div className="flex items-center justify-between">
            <span className="font-body text-[13px] text-text-secondary">Tasa de victorias</span>
            <span className="font-mono text-[13px] font-semibold tabular-nums text-foreground">
              {winRate}
            </span>
          </div>
        )}

        <div className="h-px bg-line" aria-hidden="true" />

        {/* Volumen */}
        {volume !== undefined && (
          <div className="flex items-center justify-between">
            <span className="font-body text-[13px] text-text-secondary">Volumen</span>
            <span className="font-mono text-[13px] font-semibold tabular-nums text-foreground">
              {volume} USDC
            </span>
          </div>
        )}

        <div className="h-px bg-line" aria-hidden="true" />

        {/* Comisiones */}
        {fees !== undefined && (
          <div className="flex items-center justify-between">
            <span className="font-body text-[13px] text-text-secondary">Comisiones</span>
            <span className="font-mono text-[13px] font-semibold tabular-nums text-foreground">
              {fees} USDC
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
