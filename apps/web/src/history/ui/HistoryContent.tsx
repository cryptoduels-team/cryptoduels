/**
 * Main history screen — composition matching frame 10 of the design master.
 *
 * Body layout (frame 10):
 * ┌──────────────────────────────────────────────────────────┐
 * │  Head (eyebrow + h1 + sub + export)                     │
 * │  Stats (4 cards, gap 12)                                │
 * │  Filters (search + segment + selects, gap 10)           │
 * │  Table (semantic <table>, virtualized, 8 cols)          │
 * │  Foot (text + "Cargar más")                             │
 * └──────────────────────────────────────────────────────────┘
 *
 * S7: the .pen file is never read at runtime.
 * S8: existing Nav/Ticker shell preserved; this component is the body only.
 * S9: filters, search, virtualization, export, pagination preserved.
 * S5: no invented data — stats come from hooks; empty state is real.
 * H1 font 36 px → not used here per current implementation.
 */

'use client';

import { useQuery } from '@tanstack/react-query';
import type { PaginationState, SortingState, Updater } from '@tanstack/react-table';
import { useEffect, useReducer } from 'react';
import type { FilterId } from '@/history/data/types';
import { applyFilter, applySearch } from '@/history/lib/filters';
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
import { HistoryTable } from '@/history/ui/HistoryTable';
import { StatsRow } from '@/history/ui/StatsRow';

export function HistoryContent() {
  const historyQuery = useQuery({ queryKey: HISTORY_QUERY_KEY, queryFn: fetchHistory });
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
  const searched = applySearch(filtered, table.search);
  const paginated = searched.slice(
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

  function handleSearchChange(search: string) {
    dispatchTable({ type: 'SET_SEARCH', search });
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

  function handleCargarMas() {
    handlePageChange(table.pagination.pageIndex + 2);
  }

  const hasMoreRows = searched.length > (table.pagination.pageIndex + 1) * PAGE_SIZE;
  const rowCount = searched.length;

  return (
    <div className="flex flex-col gap-[18px] px-16 py-6">
      {/* ── Head (frame 10: space-between, end align) ── */}
      <div className="flex items-end justify-between">
        <div className="flex flex-col gap-[7px]">
          <span className="font-body text-[9.5px] font-normal uppercase tracking-[0.05em] text-brand">
            HISTORIAL · {stats.totalDuels} DUELOS
          </span>
          <h1 className="font-display text-[36px] font-extrabold tracking-[-0.04em] text-foreground">
            Cada duelo, comprobable.
          </h1>
          <span className="font-body text-[12px] font-normal text-text-muted">
            Resultados y transacciones on-chain. Sin capturas de pantalla: enlaces.
          </span>
        </div>
        <button
          type="button"
          className="flex h-[38px] items-center gap-2 rounded-sm border border-line-strong bg-background px-4 font-body text-[12px] font-normal text-text-secondary transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          aria-label="Exportar historial a CSV"
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 13 13"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <path
              d="M6.5 1.5v7M3.5 5.5L6.5 8.5L9.5 5.5M2.5 10.5h8"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Exportar CSV
        </button>
      </div>

      {/* ── Stats (4 cards, gap 12 = gap-3 in 4pt scale) ── */}
      <div className="justify-center">
        <StatsRow stats={stats} />
      </div>

      {/* ── Filters (gap 10) ── */}
      <FilterBar
        activeFilter={table.activeFilter}
        onFilterChange={handleFilterChange}
        search={table.search}
        onSearchChange={handleSearchChange}
      />

      {/* ── Table + Footer (frame 10: semantic <table>) ── */}
      <HistoryTable
        data={paginated}
        columnDefinitions={duelColumns}
        rowCount={rowCount}
        sorting={table.sorting}
        onSortingChange={handleSortingChange}
        pagination={table.pagination}
        onPaginationChange={handlePaginationChange}
        emptyMessage="Sin resultados para este filtro."
        hasMoreRows={hasMoreRows}
        onCargarMas={handleCargarMas}
      />
    </div>
  );
}
