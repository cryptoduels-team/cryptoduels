/**
 * Filter bar for the history screen — matches frame 10 geometry.
 *
 * Frame 10 filters row (vertical, gap 10):
 * - Search input: 320w × 36h, icon + placeholder "Buscar por tx o rival"
 * - Segment control: pill indicator over 4 segments (30h, r-sm inset 3)
 *   "Todos", "Ganados", "Perdidos", "Reembolsos"
 * - Tier select: 36h, text + chevron
 * - Date range select: 36h, text + chevron
 *
 * The segment control drives the result filter (all/wins/losses/refunds);
 * the tier and date selects are placeholders that can be wired to API filters.
 */

'use client';

import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr';
import type { FilterId } from '@/history/data/types';
import { cn } from '@/shared/lib/cn';

// ── Segment control (wins / losses / refunds) ──

const SEGMENTS: { value: FilterId; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'wins', label: 'Ganados' },
  { value: 'losses', label: 'Perdidos' },
  { value: 'refunds', label: 'Reembolsos' },
];

// ── FilterBar props ──

interface FilterBarProps {
  activeFilter: FilterId;
  onFilterChange: (filter: FilterId) => void;
  search: string;
  onSearchChange: (search: string) => void;
}

export function FilterBar({
  activeFilter,
  onFilterChange,
  search,
  onSearchChange,
}: FilterBarProps) {
  return (
    <div className="flex items-center gap-[10px]">
      {/* Search input — 320w × 36h, frame 10 geometry */}
      <div className="flex h-9 w-80 items-center gap-2 rounded-sm border border-line bg-background px-3">
        <MagnifyingGlassIcon
          size={13}
          weight="light"
          className="text-text-muted"
          aria-hidden="true"
        />
        <input
          type="text"
          placeholder="Buscar por tx o rival"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          className="h-full flex-1 bg-transparent text-[11px] font-normal text-foreground placeholder:text-text-muted outline-none"
          aria-label="Buscar por tx o rival"
        />
      </div>

      {/* Segment control — pill indicator over active segment */}
      <fieldset
        className="flex rounded-sm border border-line bg-background p-[3px]"
        aria-label="Filtrar por resultado"
      >
        {SEGMENTS.map((seg) => {
          const active = activeFilter === seg.value;
          return (
            <button
              key={seg.value}
              type="button"
              onClick={() => onFilterChange(seg.value)}
              aria-pressed={active}
              className={cn(
                'flex h-[30px] items-center justify-center px-3 text-[11px] font-normal',
                'rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand',
                active
                  ? 'bg-elevated font-medium text-foreground'
                  : 'text-text-secondary hover:text-foreground',
              )}
            >
              {seg.label}
            </button>
          );
        })}
      </fieldset>

      {/* Tier select — placeholder dropdown */}
      <button
        type="button"
        className="flex h-9 items-center gap-2 rounded-sm border border-line bg-background px-3 text-[11px] font-normal text-text-secondary"
        aria-label="Seleccionar tier"
      >
        Todos los tiers
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="text-text-muted"
        >
          <path
            d="M3 4.5L6 7.5L9 4.5"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {/* Date range select — placeholder dropdown */}
      <button
        type="button"
        className="flex h-9 items-center gap-2 rounded-sm border border-line bg-background px-3 text-[11px] font-normal text-text-secondary"
        aria-label="Seleccionar rango de fecha"
      >
        Últimos 30 días
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="text-text-muted"
        >
          <path
            d="M3 4.5L6 7.5L9 4.5"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </div>
  );
}
