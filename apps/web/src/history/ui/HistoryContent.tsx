'use client';

import { ShieldCheckIcon } from '@phosphor-icons/react/dist/ssr';
import { useQuery } from '@tanstack/react-query';
import type { PaginationState, SortingState, Updater } from '@tanstack/react-table';
import { useEffect, useReducer } from 'react';
import { CHAIN_ID } from '@/contracts/addresses';
import type { FilterId } from '@/history/data/types';
import { applyFilter } from '@/history/lib/filters';
import { fetchHistory, HISTORY_QUERY_KEY } from '@/history/lib/history-query';
import {
  EMPTY_DATA_STATE,
  EMPTY_TABLE_STATE,
  PAGE_SIZE,
  tableReducer,
} from '@/history/lib/history-reducers';
import { duelColumns } from '@/history/ui/duel-columns';
import { FilterBar } from '@/history/ui/FilterBar';
import { HistoryEmptyState } from '@/history/ui/HistoryEmptyState';
import { Pagination } from '@/history/ui/Pagination';
import { StatsRow } from '@/history/ui/StatsRow';
import { DataTable } from '@/shared/ui/DataTable';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';

// Built once: the chain is a module constant, so a per-render array would only
// churn the table's column identity.
//
// The chain here is the app's, not the row's, because DuelRecord does not carry one.
// The day history spans two networks, this must become the row's chain: otherwise a
// Saigon row renders a mainnet explorer link, which is the defect this PR removes.
const DUEL_COLUMNS = duelColumns(CHAIN_ID);

export function HistoryContent() {
  const historyQuery = useQuery({
    queryKey: HISTORY_QUERY_KEY,
    queryFn: ({ signal }) => fetchHistory(signal),
  });
  const [table, dispatchTable] = useReducer(tableReducer, EMPTY_TABLE_STATE);

  useEffect(() => {
    if (historyQuery.isError) {
      // Without surfacing this the page would show an empty state with no trace.
      console.error(
        JSON.stringify({ action: 'history:load-failed', error: String(historyQuery.error) }),
      );
    }
  }, [historyQuery.isError, historyQuery.error]);

  const duels = historyQuery.data?.duels ?? EMPTY_DATA_STATE.duels;
  const stats = historyQuery.data?.stats ?? EMPTY_DATA_STATE.stats;
  const filtered = applyFilter(duels, table.activeFilter);
  const paginated = filtered.slice(
    table.pagination.pageIndex * PAGE_SIZE,
    (table.pagination.pageIndex + 1) * PAGE_SIZE,
  );
  if (historyQuery.isPending) {
    return null;
  }

  if (duels.length === 0) {
    return <HistoryEmptyState />;
  }

  function handleFilterChange(filter: FilterId) {
    dispatchTable({ type: 'SET_FILTER', filter });
  }

  function handlePageChange(pageNumber: number) {
    dispatchTable({
      type: 'SET_PAGINATION',
      updater: (prev) => ({ ...prev, pageIndex: pageNumber - 1 }),
    });
  }

  function handleSortingChange(updater: Updater<SortingState>) {
    dispatchTable({ type: 'SET_SORTING', updater });
  }

  function handlePaginationChange(updater: Updater<PaginationState>) {
    dispatchTable({ type: 'SET_PAGINATION', updater });
  }

  return (
    <div className="flex flex-col gap-8 px-8 pb-16 pt-8">
      <div className="flex flex-col items-center gap-1.5 pb-2 text-center">
        <EyebrowBadge>Tu historial</EyebrowBadge>
        <h1 className="font-display text-[32px] font-semibold tracking-[-0.05rem] text-foreground">
          Historial de duelos
        </h1>
        <div className="flex items-center gap-1.5 text-text-muted" aria-hidden="true">
          <ShieldCheckIcon size={14} weight="light" />
          <span className="font-body text-[13px]">Todos los resultados verificados on-chain</span>
        </div>
      </div>

      <div className="flex justify-center">
        <StatsRow stats={stats} />
      </div>

      <FilterBar activeFilter={table.activeFilter} onFilterChange={handleFilterChange} />

      <DataTable
        columns={DUEL_COLUMNS}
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
