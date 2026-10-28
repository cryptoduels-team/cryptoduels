'use client';

import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react/dist/ssr';
import { computePaginationDisplay } from '@/history/lib/pagination-math';
import { Button } from '@/shared/ui/button';

interface PaginationProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}

export function Pagination({ currentPage, totalItems, pageSize, onPageChange }: PaginationProps) {
  const { start, end, canGoPrev, canGoNext } = computePaginationDisplay({
    currentPage,
    pageSize,
    totalItems,
  });

  return (
    <nav className="flex items-center justify-between" aria-label="Paginación">
      <span className="font-body text-[13px] text-text-dimmed">
        Mostrando {start}–{end} de {totalItems}
      </span>

      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="md"
          variant="outline"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={!canGoPrev}
          aria-label="Página anterior"
        >
          <CaretLeftIcon size={14} weight="light" aria-hidden="true" />
          Anterior
        </Button>

        <Button
          type="button"
          size="md"
          variant="outline"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={!canGoNext}
          aria-label="Página siguiente"
        >
          Siguiente
          <CaretRightIcon size={14} weight="light" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
