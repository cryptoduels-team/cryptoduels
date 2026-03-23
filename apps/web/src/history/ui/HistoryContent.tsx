'use client';

import { useState } from 'react';
import { ShieldCheck } from '@phosphor-icons/react/dist/ssr';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';
import { StatsRow } from '@/history/ui/StatsRow';
import { FilterBar } from '@/history/ui/FilterBar';
import { DuelTable } from '@/history/ui/DuelTable';
import { Pagination } from '@/history/ui/Pagination';
import { MOCK_DUELS, MOCK_HISTORY_STATS } from '@/history/data/mock-duels';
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
  const [activeFilter, setActiveFilter] = useState<FilterId>('all');
  const [currentPage, setCurrentPage] = useState(1);

  function handleFilterChange(filter: FilterId) {
    setActiveFilter(filter);
    setCurrentPage(1);
  }

  const filtered = applyFilter(MOCK_DUELS, activeFilter);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  return (
    <div className="flex flex-col gap-8 px-8 pb-16 pt-8">
      {/* Page header */}
      <div className="flex flex-col items-center gap-1.5 pb-2 text-center">
        <EyebrowBadge>Your History</EyebrowBadge>
        <h1 className="font-display text-[32px] font-bold tracking-[-0.05rem] text-foreground">
          Duel History
        </h1>
        <div className="flex items-center gap-1.5 text-text-muted" aria-hidden="true">
          <ShieldCheck size={14} weight="light" />
          <span className="font-body text-[13px]">
            Todos los resultados verificados on-chain
          </span>
        </div>
      </div>

      {/* Stats row */}
      <div className="flex justify-center">
        <StatsRow stats={MOCK_HISTORY_STATS} />
      </div>

      {/* Filter bar */}
      <FilterBar activeFilter={activeFilter} onFilterChange={handleFilterChange} />

      {/* Table or empty filter state */}
      {paginated.length > 0 ? (
        <DuelTable duels={paginated} />
      ) : (
        <div
          className="flex items-center justify-center rounded-2xl border border-border-subtle bg-background-subtle py-16"
          role="status"
        >
          <p className="font-body text-[14px] text-text-muted">
            Sin resultados para este filtro.
          </p>
        </div>
      )}

      {/* Pagination — only show when there are results */}
      {filtered.length > PAGE_SIZE && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setCurrentPage}
        />
      )}
    </div>
  );
}
