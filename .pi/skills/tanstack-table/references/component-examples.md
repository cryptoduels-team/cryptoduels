# TanStack Table v9 — Component Examples

Código completo referenciado desde `SKILL.md` § Column Definitions, § Basic Table
Component y § Composable Tables. Los caveats de estos ejemplos (React Compiler,
`ColumnDef` 3-genérico, `stockFeatures`) viven en `SKILL.md`.

## Column Definitions

Use `createColumnHelper<typeof features, TData>()` for type-safe columns.

```tsx
const col = createColumnHelper<typeof features, DuelRecord>()

export const duelColumns = col.columns([
  col.accessor('game', { header: 'Juego', cell: (info) => <GameIcon game={info.getValue()} /> }),
  col.accessor('entryAmount', { header: 'Entrada', cell: (info) => <UsdcAmount value={info.getValue()} />, sortFn: 'alphanumeric' }),
  col.accessor('result', { header: 'Resultado', cell: (info) => <ResultBadge result={info.getValue()} />, filterFn: 'equals' }),
  col.display({ id: 'tx', header: 'TX', cell: (info) => <TxLink txHash={info.row.original.txHash} /> }),
])
```

Key v9 changes from v8:

- `sortingFn` → `sortFn` in column defs
- `filterFn: 'equals'` uses built-in `filterFn_equals` (register it: `filterFns: { equals: filterFn_equals }`)
- `col.columns([...])` still works — preserves variadic tuple types for per-column TValue
- `ColumnDef` takes the features first: `ColumnDef<typeof features, TData, any>`. The third `any` is required for heterogeneous column arrays — see `SKILL.md` § CryptoDuels Tables.

Wrap in `col.columns([...])` for better inference — never export a raw array.

## Basic Table Component

shadcn `<Table>` renders HTML. TanStack `useTable` owns all state logic.

```tsx
export function DataTable<TData>({
  columns, data, rowCount,
  sorting, onSortingChange, columnFilters, onColumnFiltersChange,
  pagination, onPaginationChange,
}: DataTableProps<TData>) {
  const table = useTable({
    features,
    data, columns, rowCount,
    state: { sorting, columnFilters, pagination },
    onSortingChange, onColumnFiltersChange, onPaginationChange,
  })

  return (
    <div className="rounded-border border border-border-subtle">
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id}>
              {hg.headers.map((h) => (
                <TableHead key={h.id} onClick={h.column.getToggleSortingHandler()}
                  className={h.column.getCanSort() ? 'cursor-pointer select-none' : ''}>
                  {!h.isPlaceholder && <table.FlexRender header={h} />}
                  {h.column.getIsSorted() === 'asc' && ' ↑'}
                  {h.column.getIsSorted() === 'desc' && ' ↓'}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.length ? table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>
              {row.getAllCells().map((cell) => (
                <TableCell key={cell.id}><table.FlexRender cell={cell} /></TableCell>
              ))}
            </TableRow>
          )) : (
            <TableRow><TableCell colSpan={columns.length} className="h-24 text-center text-foreground-muted">Sin resultados</TableCell></TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  )
}
```

Two rendering options available:

- `<table.FlexRender header={h} />` or `<table.FlexRender cell={cell} />` — component-based (v9)
- `flexRender(cell.column.columnDef.cell, cell.getContext())` — function-based (backward compatible)

## Composable Tables (`createTableHook`)

When multiple tables share the same features, define once:

```tsx
// hooks/table.ts
import { createTableHook, tableFeatures, rowSortingFeature, rowPaginationFeature, createSortedRowModel, createPaginatedRowModel, sortFn_alphanumeric } from '@tanstack/react-table'

const features = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric },
})

export const { useAppTable, createAppColumnHelper } = createTableHook({ features })
```

Usage:

```tsx
const { useAppTable, createAppColumnHelper } = createTableHook({ features })
const col = createAppColumnHelper<DuelRecord>()
const table = useAppTable({ columns, data })
```