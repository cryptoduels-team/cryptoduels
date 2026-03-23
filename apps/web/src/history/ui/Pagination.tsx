'use client';

import { CaretLeft, CaretRight } from '@phosphor-icons/react/dist/ssr';
import { cn } from '@/shared/lib/cn';

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}

export function Pagination({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
}: PaginationProps) {
  const start = (currentPage - 1) * pageSize + 1;
  const end = Math.min(currentPage * pageSize, totalItems);

  const canGoPrev = currentPage > 1;
  const canGoNext = currentPage < totalPages;

  return (
    <div
      className="flex items-center justify-between"
      role="navigation"
      aria-label="Paginación"
    >
      <span className="font-body text-[13px] text-text-dimmed">
        Mostrando {start}–{end} de {totalItems}
      </span>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={!canGoPrev}
          aria-label="Página anterior"
          className={cn(
            'flex items-center gap-1.5 rounded-lg border px-4 py-2',
            'font-body text-[13px] font-medium transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            canGoPrev
              ? 'border-border bg-background-surface text-text-secondary hover:border-border-bright hover:text-foreground'
              : 'border-border-subtle bg-background-subtle text-text-dimmed cursor-not-allowed',
          )}
        >
          <CaretLeft size={14} weight="light" aria-hidden="true" />
          Anterior
        </button>

        <button
          type="button"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={!canGoNext}
          aria-label="Página siguiente"
          className={cn(
            'flex items-center gap-1.5 rounded-lg border px-4 py-2',
            'font-body text-[13px] font-medium transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            canGoNext
              ? 'border-border bg-background-surface text-text-secondary hover:border-border-bright hover:text-foreground'
              : 'border-border-subtle bg-background-subtle text-text-dimmed cursor-not-allowed',
          )}
        >
          Siguiente
          <CaretRight size={14} weight="light" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
