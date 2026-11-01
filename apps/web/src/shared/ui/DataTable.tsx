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

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';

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
}: DataTableProps<TData>) {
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

  return (
    <section
      className="overflow-hidden rounded-2xl border border-history-table-border bg-history-table-bg"
      aria-label={ariaLabel ?? 'Tabla de datos'}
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
          {table.getRowModel().rows.length > 0 ? (
            table.getRowModel().rows.map((row) => (
              <TableRow key={row.id} data-state={row.getIsSelected() ? 'selected' : undefined}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))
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
    </section>
  );
}
