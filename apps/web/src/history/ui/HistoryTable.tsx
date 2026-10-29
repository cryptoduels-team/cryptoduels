/**
 * Semantic table for the duel history. Frame 10 geometry: column widths,
 * alternating-row styling, footer row.
 *
 * Handoff §9: tabla semántica (`<table>`), no divs; encabezados anunciados.
 *
 * Virtualization: when enabled, the body is windowed via @tanstack/react-virtual.
 * The scroll container is the tbody — virtualizer measures it to compute the
 * visible window. Footer stays below in <table>.
 */

import {
  type ColumnDef,
  flexRender,
  type OnChangeFn,
  type PaginationState,
  type RowData,
  type SortingState,
  stockFeatures,
  useTable,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useRef } from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/ui/table';

/** Frame 10 column widths in px (header + cells). */
const COL_WIDTHS = ['110px', '170px', '70px', '150px', '130px', '110px', '160px', 'auto'];

interface HistoryTableProps {
  data: readonly RowData[];
  columnDefinitions: ColumnDef<typeof stockFeatures, RowData>[];
  /** True when the parent has more rows to load (infinite-scroll mode). */
  hasMoreRows?: boolean;
  onCargarMas?: () => void;
  rowCount: number;
  sorting: SortingState;
  onSortingChange?: OnChangeFn<SortingState>;
  pagination: PaginationState;
  onPaginationChange?: OnChangeFn<PaginationState>;
  emptyMessage?: string;
  /**
   * Window the body instead of rendering every row. Off by default.
   * Turn on for large lists (design HANDOFF-v2 §6.4: 10 000 rows,
   * about 20 in the DOM).
   */
  virtualize?: boolean;
  /** Height of the virtualized viewport (default 640px). */
  viewportHeight?: number;
}

export function HistoryTable({
  data,
  columnDefinitions,
  hasMoreRows,
  onCargarMas,
  rowCount,
  sorting,
  onSortingChange,
  pagination,
  onPaginationChange,
  emptyMessage = 'Sin resultados.',
  virtualize = false,
  viewportHeight = 640,
}: HistoryTableProps) {
  const table = useTable({
    features: stockFeatures,
    data,
    columns: columnDefinitions,
    rowCount,
    state: {
      ...(sorting !== undefined ? { sorting } : {}),
      ...(pagination !== undefined ? { pagination } : {}),
    },
    onSortingChange,
    onPaginationChange,
    manualSorting: true,
    manualPagination: true,
    manualFiltering: true,
    autoResetPageIndex: false,
  });

  const rows = table.getRowModel().rows;

  // Virtualization only: the body is windowed when virtualize is true.
  // When off, every row renders normally (no scroll element, no spacers).
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const bodyStyle = virtualize
    ? { height: 51 * rows.length, overflow: 'auto' as const, maxHeight: viewportHeight }
    : undefined;

  const virtualizer = useVirtualizer({
    count: virtualize ? rows.length : 0,
    enabled: virtualize,
    getScrollElement: () => bodyRef.current,
    estimateSize: () => 51,
    overscan: 5,
  });

  const virtualItems = virtualizer.getVirtualItems();
  const padTop = virtualItems[0]?.start ?? 0;
  const padBottom = virtualizer.getTotalSize() - (virtualItems.at(-1)?.end ?? 0);
  const visibleEntries = virtualItems
    .map((item) => ({ row: rows[item.index], index: item.index }))
    .filter((entry): entry is { row: (typeof rows)[number]; index: number } => entry.row != null);

  return (
    <section
      className="overflow-hidden rounded-md border border-line bg-surface"
      aria-label="Tabla de historial"
    >
      <Table>
        {/* Header row (frame 10: 38 px, card bg) */}
        <TableHeader className="bg-card [&_tr]:border-b-0">
          <TableRow>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="h-[38px]">
                {headerGroup.headers.map((header, colIndex) => (
                  <TableHead
                    key={header.id}
                    className="h-[38px] bg-card px-4 py-0"
                    style={COL_WIDTHS[colIndex] ? { width: COL_WIDTHS[colIndex] } : undefined}
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableRow>
        </TableHeader>

        {/* Body */}
        <TableBody ref={bodyRef} style={bodyStyle}>
          {rows.length > 0 ? (
            virtualize ? (
              <>
                {/* Spacer row for top offset */}
                {padTop > 0 && (
                  <tr>
                    <td colSpan={columnDefinitions.length} style={{ height: padTop }} />
                  </tr>
                )}
                {/* Virtualized window — rows outside viewport are omitted from DOM */}
                {visibleEntries.map(({ row, index }) => {
                  const isEven = index % 2 === 0;
                  return (
                    <TableRow
                      key={row.id}
                      className="h-[50px] px-4 py-0"
                      data-state={row.getIsSelected() ? 'selected' : undefined}
                      style={isEven ? undefined : { backgroundColor: 'var(--background-surface)' }}
                    >
                      {row.getVisibleCells().map((cell, colIndex) => (
                        <TableCell
                          key={cell.id}
                          className="px-4 py-0"
                          style={COL_WIDTHS[colIndex] ? { width: COL_WIDTHS[colIndex] } : undefined}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })}
                {/* Spacer row for bottom offset */}
                {padBottom > 0 && (
                  <tr>
                    <td colSpan={columnDefinitions.length} style={{ height: padBottom }} />
                  </tr>
                )}
              </>
            ) : (
              /* Non-virtualized: render every row normally */
              rows.map((row, rowIndex) => {
                const isEven = rowIndex % 2 === 0;
                return (
                  <TableRow
                    key={row.id}
                    className="h-[50px] px-4 py-0"
                    data-state={row.getIsSelected() ? 'selected' : undefined}
                    style={isEven ? undefined : { backgroundColor: 'var(--background-surface)' }}
                  >
                    {row.getVisibleCells().map((cell, colIndex) => (
                      <TableCell
                        key={cell.id}
                        className="px-4 py-0"
                        style={COL_WIDTHS[colIndex] ? { width: COL_WIDTHS[colIndex] } : undefined}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })
            )
          ) : (
            <TableRow>
              <TableCell
                colSpan={columnDefinitions.length}
                className="h-[50px] px-4 py-0 text-center font-body text-[13px] text-text-muted"
              >
                {emptyMessage}
              </TableCell>
            </TableRow>
          )}
        </TableBody>

        {/* Footer row (frame 10) */}
        <TableFooter>
          <TableRow className="h-[34px]">
            <TableCell colSpan={columnDefinitions.length} className="h-[34px] px-4 py-0">
              <div className="flex h-full items-center justify-between">
                <span className="font-body text-[9.5px] text-text-muted">
                  Mostrando {Math.min(data.length, 6)} de {rowCount} · virtualizado, no paginado
                </span>
                {hasMoreRows && (
                  <button
                    type="button"
                    onClick={onCargarMas}
                    className="inline-flex items-center gap-[7px] font-body text-[11px] font-normal text-text-secondary hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:rounded-sm"
                  >
                    Cargar más
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 12 12"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                      aria-hidden="true"
                      className="text-text-secondary"
                    >
                      <path
                        d="M4.5 9L7.5 6L4.5 3"
                        stroke="currentColor"
                        strokeWidth="1.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                )}
              </div>
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </section>
  );
}
