'use client';

import {
  type ColumnDef,
  coreRowModelsFeature,
  flexRender,
  type OnChangeFn,
  type PaginationState,
  type SortingState,
  stockFeatures,
  useTable,
} from '@tanstack/react-table';
import type { RowData } from '@tanstack/table-core';

// Merge core row model feature with stockFeatures so getRowModel() works.
// stockFeatures covers sorting, selection, pagination, filtering, pinning, etc.
// but does NOT include the core row model feature — without it, getRowModel()
// would fail at runtime. This pattern (merge stockFeatures + extra) is the
// TanStack Table v9 way to add features (engram daily-review fix).
const DATASET_FEATURES = { ...stockFeatures, ...coreRowModelsFeature } as typeof stockFeatures;

import { useVirtualizer } from '@tanstack/react-virtual';
import { useRef } from 'react';

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';

/** Rows a virtualised table fits on screen before it starts scrolling. */
const DEFAULT_TABLE_VIEWPORT_HEIGHT = 640;

interface DataTableProps<TData extends RowData> {
  columns: ColumnDef<typeof stockFeatures, TData>[];
  data: TData[];
  rowCount?: number;
  sorting?: SortingState;
  onSortingChange?: OnChangeFn<SortingState>;
  pagination?: PaginationState;
  onPaginationChange?: OnChangeFn<PaginationState>;
  emptyMessage?: string;
  ariaLabel?: string;
  /**
   * Window the body instead of rendering every row. Off by default so no
   * screen changes shape; the history screen turns it on for long lists
   * (design/HANDOFF-v2.md 6.4: 10.000 rows, about 20 in the DOM).
   */
  virtualize?: boolean;
  /** Height of the scrolling viewport when virtualize is on. */
  viewportHeight?: number;
}

export function DataTable<TData extends RowData>({
  columns,
  data,
  rowCount,
  sorting,
  onSortingChange,
  pagination,
  onPaginationChange,
  emptyMessage = 'Sin resultados.',
  ariaLabel,
  virtualize = false,
  viewportHeight = DEFAULT_TABLE_VIEWPORT_HEIGHT,
}: DataTableProps<TData>) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const table = useTable<typeof stockFeatures, TData>({
    features: DATASET_FEATURES,
    data,
    columns,
    rowCount,
    state: {
      ...(sorting !== undefined ? { sorting } : {}),
      ...(pagination !== undefined ? { pagination } : {}),
    },
    onSortingChange,
    onPaginationChange,
    // Server-side ready: always manual.* = true.
    // The parent component controls pagination, sorting, and filtering; the table
    // never mutates state locally (tanstack-table/pattern/manual-*)
    manualSorting: true,
    manualPagination: true,
    manualFiltering: true,
    // The table is fully controlled: the parent owns pagination and passes a fresh
    // sliced array on every render. TanStack's auto-reset would reset the page
    // index on each "data change", re-enter onPaginationChange and pin the
    // component in an endless update cycle that abandons the commit
    // (measured: pagination frozen while the page still renders).
    autoResetPageIndex: false,
  });

  const rows = table.getRowModel().rows;

  const virtualizer = useVirtualizer({
    count: virtualize ? rows.length : 0,
    // Without this the hook still attaches scroll and resize observers to a
    // table that renders every row anyway - which is the default. The option
    // exists precisely so a non-virtualised table costs nothing.
    enabled: virtualize,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 56,
    overscan: 8,
  });

  const virtualItems = virtualize ? virtualizer.getVirtualItems() : [];
  const windowed = virtualItems.length > 0;
  const padTop = windowed ? virtualItems[0].start : 0;
  const padBottom = windowed
    ? virtualizer.getTotalSize() - virtualItems[virtualItems.length - 1].end
    : 0;
  const visibleRows = windowed ? virtualItems.map((item) => rows[item.index]) : rows;

  return (
    <section
      className="overflow-hidden rounded-2xl border border-history-table-border bg-history-table-bg"
      aria-label={ariaLabel ?? 'Tabla de datos'}
    >
      <div
        ref={scrollRef}
        className={virtualize ? 'overflow-auto' : undefined}
        style={virtualize ? { maxHeight: viewportHeight } : undefined}
      >
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>

          <TableBody>
            {/* D4 animation exception: no AnimatePresence here. The empty state
              is a <TableRow>/<tr> inside <TableBody>/<tbody>. Inserting a
              motion wrapper between <tbody> and <tr> produces invalid HTML and
              causes table layout reflows. The GGA flagged this as exception-worthy
              ("dentro de <Table>"). TransactionList uses AnimatePresence for the
              equivalent swap — it works there because empty↔rows are siblings in
              a plain <div>, not constrained by table element rules. */}
            {rows.length > 0 ? (
              <>
                {padTop > 0 && (
                  <tr>
                    <td colSpan={columns.length} style={{ height: padTop }} />
                  </tr>
                )}
                {visibleRows.map((row) => (
                  <TableRow key={row.id} data-state={row.getIsSelected() ? 'selected' : undefined}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
                {padBottom > 0 && (
                  <tr>
                    <td colSpan={columns.length} style={{ height: padBottom }} />
                  </tr>
                )}
              </>
            ) : (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="py-16 text-center font-body text-[14px] text-text-muted"
                >
                  {emptyMessage}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
