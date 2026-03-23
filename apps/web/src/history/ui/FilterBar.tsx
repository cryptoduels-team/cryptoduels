'use client';

import { cn } from '@/shared/lib/cn';
import type { FilterId } from '@/history/data/types';

interface FilterOption {
  id: FilterId;
  label: string;
}

const FILTER_OPTIONS: FilterOption[] = [
  { id: 'all', label: 'Todos' },
  { id: 'wins', label: 'Victorias' },
  { id: 'losses', label: 'Derrotas' },
  { id: 'coin-flip', label: 'Coin Flip' },
  { id: 'dice-roll', label: 'Dice Roll' },
  { id: 'higher-lower', label: 'Higher/Lower' },
];

interface FilterBarProps {
  activeFilter: FilterId;
  onFilterChange: (filter: FilterId) => void;
}

export function FilterBar({ activeFilter, onFilterChange }: FilterBarProps) {
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="group"
      aria-label="Filtrar duelos"
    >
      {FILTER_OPTIONS.map((option) => {
        const isActive = activeFilter === option.id;
        return (
          <button
            key={option.id}
            type="button"
            onClick={() => onFilterChange(option.id)}
            aria-pressed={isActive}
            className={cn(
              'rounded-full px-4 py-[7px]',
              'font-body text-[13px] transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              isActive
                ? [
                    'bg-[var(--accent-bg-subtle)] border border-[var(--accent-border-translucent)]',
                    'font-semibold text-accent',
                  ]
                : [
                    'bg-background-surface border border-border',
                    'font-medium text-text-muted hover:text-text-secondary hover:border-border-bright',
                  ],
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
