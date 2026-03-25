'use client';

import { useState } from 'react';
import { ShieldCheck } from '@phosphor-icons/react/dist/ssr';
import { type PaginationState, type SortingState } from '@tanstack/react-table';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';
import { DataTable } from '@/shared/ui/DataTable';
import { StatsRow } from '@/history/ui/StatsRow';
import { FilterBar } from '@/history/ui/FilterBar';
import { Pagination } from '@/history/ui/Pagination';
import { duelColumns } from '@/history/ui/duel-columns';
import { MOCK_DUELS, MOCK_HISTORY_STATS } from '@/history/data/mock-duels';
import { HistoryEmptyState } from '@/history/ui/HistoryEmptyState';
import type { FilterId } from '@/history/data/types';

const PAGE_SIZE = 8;

function applyFilter(duels: typeof MOCK_DUELS, filter: FilterId) {
  switch (filter) {
    case 'wins':
      return duels.filter((d) => d.result === 'won');
    case 'losses':
      return duels.filter((d) => d.result === 'lost');
    case 'coin-flip':
      return duels.filter((d) => d.gameId === 'coin-flip');
    case 'dice-roll':
      return duels.filter((d) => d.gameId === 'dice-roll');
    case 'higher-lower':
      return duels.filter((d) => d.gameId === 'higher-lower');
    default:
      return duels;
  }
}

export function HistoryContent() {
  // MOCK_DUELS is a module-level constant: this guard is always evaluated before
  // any hooks, so it is safe to return early here without violating Rules of React.
  if (MOCK_DUELS.length === 0) {
    return <HistoryEmptyState />;
  }

  const [activeFilter, setActiveFilter] = useState<FilterId>('all');
  const [sorting, setSorting] = useState<SortingState>([]);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });

  function handleFilterChange(filter: FilterId) {
    setActiveFilter(filter);
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }

  const filtered = applyFilter(MOCK_DUELS, activeFilter);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice(
    pagination.pageIndex * PAGE_SIZE,
    (pagination.pageIndex + 1) * PAGE_SIZE,
  );

  // Bridge TanStack PaginationState (0-indexed) to existing Pagination component (1-indexed)
  const currentPage = pagination.pageIndex + 1;
  function handlePageChange(page: number) {
    setPagination((prev) => ({ ...prev, pageIndex: page - 1 }));
  }

  return (
    <div className="flex flex-col gap-8 px-8 pb-16 pt-8">
      {/* Page header */}
      <div className="flex flex-col items-center gap-1.5 pb-2 text-center">
        <EyebrowBadge>Tu historial</EyebrowBadge>
        <h1 className="font-display text-[32px] font-bold tracking-[-0.05rem] text-foreground">
          Historial de duelos
        </h1>
        <div className="flex items-center gap-1.5 text-text-muted" aria-hidden="true">
          <ShieldCheck size={14} weight="light" />
          <span className="font-body text-[13px]">Todos los resultados verificados on-chain</span>
        </div>
      </div>

      {/* Stats row */}
      <div className="flex justify-center">
        <StatsRow stats={MOCK_HISTORY_STATS} />
      </div>

      {/* Filter bar */}
      <FilterBar activeFilter={activeFilter} onFilterChange={handleFilterChange} />

      {/* Data table */}
      <DataTable
        columns={duelColumns}
        data={paginated}
        rowCount={filtered.length}
        sorting={sorting}
        onSortingChange={setSorting}
        pagination={pagination}
        onPaginationChange={setPagination}
        emptyMessage="Sin resultados para este filtro."
      />

      {/* Pagination — only show when there are results */}
      {filtered.length > PAGE_SIZE && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={handlePageChange}
        />
      )}
    </div>
  );
}
