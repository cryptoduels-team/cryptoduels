'use client';

import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  type OnChangeFn,
  type PaginationState,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';

interface DataTableProps<TData> {
  // biome-ignore lint/suspicious/noExplicitAny: TanStack Table v8 ColumnDef is invariant in TValue; `any` is required for heterogeneous accessor arrays (mixed column value types). `unknown` breaks assignability because TValue appears in both AccessorFn return and ColumnDefTemplate parameter positions.
  columns: ColumnDef<TData, any>[];
  data: TData[];
  rowCount?: number;
  sorting?: SortingState;
  onSortingChange?: OnChangeFn<SortingState>;
  pagination?: PaginationState;
  onPaginationChange?: OnChangeFn<PaginationState>;
  emptyMessage?: string;
  ariaLabel?: string;
}

export function DataTable<TData>({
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
  // React Compiler opt-out: TanStack Table v8 is compiler-incompatible (React
  // Compiler PR #31820). useReactTable returns a stable object with methods that
  // read mutable internal state; compiling this component makes sorting/pagination
  // silently stop reacting in a production build. See react-table-compiler-optout.test.ts.
  'use no memo';
  // react-doctor-disable-next-line react-hooks-js/incompatible-library -- TanStack Table v8 compiler incompatibility, already mitigated by the 'use no memo' opt-out above
  const table = useReactTable<TData>({
    data,
    columns,
    rowCount,
    state: {
      ...(sorting !== undefined ? { sorting } : {}),
      ...(pagination !== undefined ? { pagination } : {}),
    },
    onSortingChange,
    onPaginationChange,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualPagination: true,
    manualFiltering: true,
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
