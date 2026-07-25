'use client';

import { ShieldCheck } from '@phosphor-icons/react/dist/ssr';
import { useEffect, useReducer } from 'react';
import type { FilterId } from '@/history/data/types';
import { applyFilter } from '@/history/lib/filters';
import {
  EMPTY_DATA_STATE,
  EMPTY_TABLE_STATE,
  PAGE_SIZE,
  dataReducer,
  tableReducer,
} from '@/history/lib/history-reducers';
import { duelColumns } from '@/history/ui/duel-columns';
import { FilterBar } from '@/history/ui/FilterBar';
import { HistoryEmptyState } from '@/history/ui/HistoryEmptyState';
import { Pagination } from '@/history/ui/Pagination';
import { StatsRow } from '@/history/ui/StatsRow';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { DataTable } from '@/shared/ui/DataTable';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';
import type { OnChangeFn } from '@tanstack/react-table';

export function HistoryContent() {
  const [data, dispatchData] = useReducer(dataReducer, {
    ...EMPTY_DATA_STATE,
    loaded: !IS_MOCK_MODE,
  });
  const [table, dispatchTable] = useReducer(tableReducer, EMPTY_TABLE_STATE);

  useEffect(() => {
    if (!IS_MOCK_MODE) return;
    import('@/history/data/mock-duels').then((mod) => {
      dispatchData({ type: 'LOADED', duels: mod.MOCK_DUELS, stats: mod.MOCK_HISTORY_STATS });
    });
  }, []);

  if (!data.loaded) {
    return null;
  }

  if (data.duels.length === 0) {
    return <HistoryEmptyState />;
  }

  const filtered = applyFilter(data.duels, table.activeFilter);
  const paginated = filtered.slice(
    table.pagination.pageIndex * PAGE_SIZE,
    (table.pagination.pageIndex + 1) * PAGE_SIZE,
  );

  function handleFilterChange(filter: FilterId) {
    dispatchTable({ type: 'SET_FILTER', filter });
  }

  function handlePageChange(page: number) {
    dispatchTable({
      type: 'SET_PAGINATION',
      updater: (prev: import('@tanstack/react-table').PaginationState) => ({ ...prev, pageIndex: page - 1 }),
    });
  }

  function handleSortingChange(updater: import('@tanstack/react-table').SortingState | ((prev: import('@tanstack/react-table').SortingState) => import('@tanstack/react-table').SortingState)) {
    dispatchTable({ type: 'SET_SORTING', updater: updater as any });
  }

  function handlePaginationChange(updater: import('@tanstack/react-table').PaginationState | ((prev: import('@tanstack/react-table').PaginationState) => import('@tanstack/react-table').PaginationState)) {
    dispatchTable({ type: 'SET_PAGINATION', updater: updater as any });
  }

  return (
    <div className="flex flex-col gap-8 px-8 pb-16 pt-8">
      <div className="flex flex-col items-center gap-1.5 pb-2 text-center">
        <EyebrowBadge>Tu historial</EyebrowBadge>
        <h1 className="font-display text-[32px] font-semibold tracking-[-0.05rem] text-foreground">
          Historial de duelos
        </h1>
        <div className="flex items-center gap-1.5 text-text-muted" aria-hidden="true">
          <ShieldCheck size={14} weight="light" />
          <span className="font-body text-[13px]">Todos los resultados verificados on-chain</span>
        </div>
      </div>

      <div className="flex justify-center">
        <StatsRow stats={data.stats} />
      </div>

      <FilterBar activeFilter={table.activeFilter} onFilterChange={handleFilterChange} />

      <DataTable
        columns={duelColumns}
        data={paginated}
        rowCount={filtered.length}
        sorting={table.sorting}
        onSortingChange={handleSortingChange}
        pagination={table.pagination}
        onPaginationChange={handlePaginationChange}
        emptyMessage="Sin resultados para este filtro."
      />

      {filtered.length > PAGE_SIZE && (
        <Pagination
          currentPage={table.pagination.pageIndex + 1}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={handlePageChange}
        />
      )}
    </div>
  );
}
