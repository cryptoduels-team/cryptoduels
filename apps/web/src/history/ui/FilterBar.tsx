'use client';

import type { FilterId } from '@/history/data/types';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/button';

interface FilterOption {
  id: FilterId;
  label: string;
}

const FILTER_OPTIONS: FilterOption[] = [
  { id: 'all', label: 'Todos' },
  { id: 'wins', label: 'Victorias' },
  { id: 'losses', label: 'Derrotas' },
  { id: 'coin-flip', label: 'Cara o cruz' },
  { id: 'dice-roll', label: 'Lanza dados' },
  { id: 'higher-lower', label: 'Mayor/menor' },
];

interface FilterBarProps {
  activeFilter: FilterId;
  onFilterChange: (filter: FilterId) => void;
}

export function FilterBar({ activeFilter, onFilterChange }: FilterBarProps) {
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="toolbar"
      aria-orientation="horizontal"
      aria-label="Filtrar duelos"
    >
      {FILTER_OPTIONS.map((option) => {
        const isActive = activeFilter === option.id;
        return (
          <Button
            key={option.id}
            type="button"
            size="sm"
            variant={isActive ? 'outline' : 'ghost'}
            onClick={() => onFilterChange(option.id)}
            aria-pressed={isActive}
            className={cn(
              'font-normal',
              isActive &&
                'border-accent-border-subtle bg-accent-bg-subtle font-semibold text-accent',
            )}
          >
            {option.label}
          </Button>
        );
      })}
    </div>
  );
}
