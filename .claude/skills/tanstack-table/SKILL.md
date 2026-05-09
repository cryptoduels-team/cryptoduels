---
name: tanstack-table
description: TanStack Table v8 headless data table for CryptoDuels — column definitions, sorting, filtering, pagination, virtualization, shadcn/ui integration, server-side patterns, TanStack Query coordination. Triggers on useReactTable, createColumnHelper, columnDef, DataTable, manualPagination, manualSorting, getCoreRowModel, flexRender, useVirtualizer, tanstack table, data table, column definitions, row model, header groups, DuelTable, TransactionTable, LeaderboardTable, LobbyPlayerList, table sorting, table filtering, table pagination, table virtualization.
scope: frontend
auto_invoke:
  - "Use when relevant: TanStack Table v8 headless data table for CryptoDuels — column definitions, sorting, filtering, pagination, virtualization, shadcn/ui integration, server-side patterns, TanStack Query coordination"
---

# TanStack Table v8 — CryptoDuels Integration

## Setup

```bash
npm install @tanstack/react-table
# shadcn Table component (HTML shell only — no logic)
npx shadcn@latest add table
```

Use **v8 stable** API throughout. Do NOT use v9/alpha API (`useTable`, `tableFeatures`, `createCoreRowModel`).

> **Estado de v9 (verificado 2026-05-01):** v9 sigue en alpha (`9.0.0-alpha.29`), sin fecha de release. Cambios planificados (informativos, NO migrar todavía):
> - Rename `useReactTable` → `useTable`
> - Bundle size 4–6 kB (vs ~16 kB de v8) con tree-shaking real
> - Opciones de import-time renombradas con prefijo `_features` y `_rowModels`
> - Compatibilidad oficial con React Compiler
> - Plugin system público
>
> Mientras v9 no sea estable, el proyecto se queda en v8 (`@tanstack/react-table@^8.21.3`). El patrón de este SKILL ya está estructurado para minimizar coste de migración cuando llegue (controlled state + manual mode).

---

## Column Definitions

Use `createColumnHelper<TData>()` for type-safe columns. Three column types:

- **accessor** — maps to a data field, sortable/filterable
- **display** — no data field, for action buttons or computed cells
- **group** — groups columns under a header

```typescript
// duels/components/duel-table/columns.tsx
import { createColumnHelper } from '@tanstack/react-table'
import type { DuelRecord } from '@/duels/types'

const col = createColumnHelper<DuelRecord>()

export const duelColumns = col.columns([
  col.accessor('game', {
    header: 'Juego',
    cell: (info) => <GameIcon game={info.getValue()} />,
    enableSorting: false,
  }),
  col.accessor('opponentAddress', {
    header: 'Oponente',
    cell: (info) => <AddressBadge address={info.getValue()} />,
    enableColumnFilter: false,
  }),
  col.accessor('entryAmount', {
    header: 'Entrada',
    cell: (info) => <UsdcAmount value={info.getValue()} />,
    sortingFn: 'alphanumeric',
  }),
  col.accessor('result', {
    header: 'Resultado',
    cell: (info) => <ResultBadge result={info.getValue()} />,
    filterFn: 'equals',
  }),
  col.accessor('resolvedAt', {
    header: 'Fecha',
    cell: (info) => <RelativeTime timestamp={info.getValue()} />,
    sortingFn: 'datetime',
  }),
  col.display({
    id: 'tx',
    header: 'TX',
    cell: (info) => (
      <TxLink txHash={info.row.original.txHash} />
    ),
  }),
])
```

Wrap in `col.columns([...])` for better inference — never export a raw array.

---

## Basic Table Component

shadcn `<Table>` renders HTML. TanStack `useReactTable` owns all state logic.

```typescript
// duels/components/duel-table/data-table.tsx
'use client'

import {
  useReactTable,
  getCoreRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
  type ColumnFiltersState,
  type PaginationState,
} from '@tanstack/react-table'
import {
  Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow,
} from '@/components/ui/table'

interface DataTableProps<TData> {
  columns: ColumnDef<TData, unknown>[]
  data: TData[]
  rowCount: number                    // total rows (server-side)
  sorting: SortingState
  onSortingChange: (s: SortingState) => void
  columnFilters: ColumnFiltersState
  onColumnFiltersChange: (f: ColumnFiltersState) => void
  pagination: PaginationState
  onPaginationChange: (p: PaginationState) => void
}

export function DataTable<TData>({
  columns, data, rowCount,
  sorting, onSortingChange,
  columnFilters, onColumnFiltersChange,
  pagination, onPaginationChange,
}: DataTableProps<TData>) {
  const table = useReactTable({
    data,
    columns,
    rowCount,                         // required for server-side page count
    state: { sorting, columnFilters, pagination },
    onSortingChange,
    onColumnFiltersChange,
    onPaginationChange,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,              // always — server-side ready from day 1
    manualFiltering: true,
    manualPagination: true,
  })

  return (
    <div className="rounded-border border border-border-subtle">
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  onClick={header.column.getToggleSortingHandler()}
                  className={header.column.getCanSort() ? 'cursor-pointer select-none' : ''}
                >
                  {header.isPlaceholder
                    ? null
                    : flexRender(header.column.columnDef.header, header.getContext())}
                  {header.column.getIsSorted() === 'asc' && ' ↑'}
                  {header.column.getIsSorted() === 'desc' && ' ↓'}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.length ? (
            table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={columns.length} className="h-24 text-center text-foreground-muted">
                Sin resultados
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  )
}
```

---

## Sorting

Always use `manualSorting: true` — even during the mock-data phase. This ensures zero migration cost when the API is ready.

```typescript
// State lives in the parent page component
const [sorting, setSorting] = useState<SortingState>([
  { id: 'resolvedAt', desc: true },   // default: newest first
])
```

Map TanStack sort state to API params:

```typescript
const sortParam = sorting[0]
  ? `${sorting[0].desc ? '-' : ''}${sorting[0].id}`
  : '-resolvedAt'
```

---

## Filtering

Always use `manualFiltering: true`. For game type, use a faceted select outside the table:

```typescript
const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])

// Extract filter values for the query
const gameFilter = columnFilters.find((f) => f.id === 'game')?.value as string | undefined
const resultFilter = columnFilters.find((f) => f.id === 'result')?.value as string | undefined
```

Toolbar example con Phosphor icons:

```tsx
// duels/components/duel-table/duel-table-toolbar.tsx
import { FunnelSimple } from '@phosphor-icons/react'

export function DuelTableToolbar({ columnFilters, onColumnFiltersChange }: {
  columnFilters: ColumnFiltersState; onColumnFiltersChange: (f: ColumnFiltersState) => void
}) {
  const setFilter = (id: string, value: string | undefined) => {
    onColumnFiltersChange(
      value ? [...columnFilters.filter((f) => f.id !== id), { id, value }]
            : columnFilters.filter((f) => f.id !== id)
    )
  }
  return (
    <div className="flex items-center gap-2 mb-4">
      <FunnelSimple className="text-foreground-muted" weight="light" />
      <GameFilterSelect onChange={(v) => setFilter('game', v)} />
      <ResultFilterSelect onChange={(v) => setFilter('result', v)} />
    </div>
  )
}
```

---

## Pagination

Always use `manualPagination: true`. Pass `rowCount` so TanStack can compute `pageCount`.

```typescript
const [pagination, setPagination] = useState<PaginationState>({
  pageIndex: 0,
  pageSize: 20,
})
```

Pagination controls:

```tsx
// duels/components/duel-table/duel-table-pagination.tsx
export function TablePagination({
  table,
}: { table: ReturnType<typeof useReactTable<DuelRecord>> }) {
  return (
    <div className="flex items-center justify-between px-2 py-3">
      <span className="text-sm text-foreground-muted">
        Página {table.getState().pagination.pageIndex + 1} de{' '}
        {table.getPageCount()}
      </span>
      <div className="flex gap-2">
        <button
          onClick={() => table.previousPage()}
          disabled={!table.getCanPreviousPage()}
          className="btn-ghost text-sm disabled:opacity-40"
        >
          Anterior
        </button>
        <button
          onClick={() => table.nextPage()}
          disabled={!table.getCanNextPage()}
          className="btn-ghost text-sm disabled:opacity-40"
        >
          Siguiente
        </button>
      </div>
    </div>
  )
}
```

---

## Virtualización (> 500 filas)

TanStack Table NO trae virtualización built-in. Para listas largas usa `@tanstack/react-virtual` (ya instalado: `^3.13.24`).

| Tabla | Virtualizar |
|------|---|
| `DuelTable`, `TransactionTable` (paginadas 20/page) | NO |
| `LeaderboardTable` (top 100 con scroll infinito > 200 filas en DOM) | SÍ |
| `LobbyPlayerList` (jugadores online > 500) | SÍ |

```tsx
// lobby/components/lobby-player-table.tsx
const parentRef = useRef<HTMLDivElement>(null)
const table = useReactTable({ data, columns, getCoreRowModel: getCoreRowModel() })
const { rows } = table.getRowModel()

const rowVirtualizer = useVirtualizer({
  count: rows.length,
  getScrollElement: () => parentRef.current,
  estimateSize: () => 48,           // altura FIJA: sin jitter
  overscan: 10,                     // buffer fuera del viewport
})

return (
  <div ref={parentRef} className="h-[600px] overflow-auto">
    <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative' }}>
      {rowVirtualizer.getVirtualItems().map((vRow) => {
        const row = rows[vRow.index]
        return (
          <div key={row.id} className="absolute top-0 left-0 w-full flex"
               style={{ transform: `translateY(${vRow.start}px)`, height: 48 }}>
            {row.getVisibleCells().map((cell) => (
              <div key={cell.id} className="flex-1 px-3 py-2">
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </div>
            ))}
          </div>
        )
      })}
    </div>
  </div>
)
```

**Reglas:** altura FIJA (no variable, evita re-medición y jitter). `<div>` con flex en lugar de `<table>` (`position: absolute` rompe layout nativo de `<tr>/<td>`). El row model de TanStack sigue funcionando — virtualizas sobre `rows` ya sorteado/filtrado. NO mezclar virtualización + paginación: una u otra.

---

## TanStack Query Integration

Table state drives query keys. When state changes, React Query refetches automatically.

```typescript
// duels/components/duel-table/use-duel-table-query.ts
import { useQuery } from '@tanstack/react-query'
import type { SortingState, ColumnFiltersState, PaginationState } from '@tanstack/react-table'

export function useDuelTableQuery(
  sorting: SortingState,
  columnFilters: ColumnFiltersState,
  pagination: PaginationState,
) {
  const gameFilter = columnFilters.find((f) => f.id === 'game')?.value as string | undefined
  const resultFilter = columnFilters.find((f) => f.id === 'result')?.value as string | undefined
  const sortParam = sorting[0]
    ? `${sorting[0].desc ? '-' : ''}${sorting[0].id}`
    : '-resolvedAt'

  return useQuery({
    queryKey: [
      'duels',
      'history',
      { sort: sortParam, game: gameFilter, result: resultFilter },
      { page: pagination.pageIndex, pageSize: pagination.pageSize },
    ],
    queryFn: () =>
      fetchDuelHistory({
        sort: sortParam,
        game: gameFilter,
        result: resultFilter,
        page: pagination.pageIndex,
        pageSize: pagination.pageSize,
      }),
    placeholderData: (prev) => prev,   // keep stale data while loading
    staleTime: 30_000,
  })
}
```

Compose in the page:

```tsx
// duels/components/duel-table/duel-history-table.tsx
'use client'
export function DuelHistoryTable() {
  const [sorting, setSorting] = useState<SortingState>([{ id: 'resolvedAt', desc: true }])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 20 })

  // Reset page 0 al cambiar sorting/filters
  const handleSortingChange = (s: SortingState) => { setSorting(s); setPagination((p) => ({ ...p, pageIndex: 0 })) }
  const handleFiltersChange = (f: ColumnFiltersState) => { setColumnFilters(f); setPagination((p) => ({ ...p, pageIndex: 0 })) }

  const { data, isPending } = useDuelTableQuery(sorting, columnFilters, pagination)

  return (
    <div>
      <DuelTableToolbar columnFilters={columnFilters} onColumnFiltersChange={handleFiltersChange} />
      {isPending
        ? <TableSkeleton rows={pagination.pageSize} cols={duelColumns.length} />
        : <DataTable columns={duelColumns} data={data?.items ?? []} rowCount={data?.total ?? 0}
            sorting={sorting} onSortingChange={handleSortingChange}
            columnFilters={columnFilters} onColumnFiltersChange={handleFiltersChange}
            pagination={pagination} onPaginationChange={setPagination} />}
    </div>
  )
}
```

---

## CryptoDuels Tables

### DuelTable (historial de duelos)

File structure: `duels/components/duel-table/`

| File | Purpose |
|------|---------|
| `columns.tsx` | Column definitions using `DuelRecord` type |
| `data-table.tsx` | Generic `<DataTable>` shell |
| `duel-table-toolbar.tsx` | Game + result filter selects |
| `duel-table-pagination.tsx` | Pagination controls |
| `duel-history-table.tsx` | Composed feature component with Query |
| `use-duel-table-query.ts` | TanStack Query hook |

Columns: `game` | `opponentAddress` | `entryAmount` | `result` | `resolvedAt` | `tx` (display)

Features: sorting (amount, date) + filtering (game type, result) + pagination (20/page)

### TransactionTable (wallet overview)

File structure: `wallet/components/transaction-table/`

Simpler — no filtering needed. Sorting by date only.

```typescript
const col = createColumnHelper<Transaction>()

export const transactionColumns = col.columns([
  col.accessor('type', {
    header: 'Tipo',
    cell: (info) => <TransactionTypeBadge type={info.getValue()} />,
  }),
  col.accessor('description', { header: 'Descripción' }),
  col.accessor('amount', {
    header: 'Monto',
    cell: (info) => <UsdcAmount value={info.getValue()} signed />,
    sortingFn: 'alphanumeric',
  }),
  col.accessor('timestamp', {
    header: 'Tiempo',
    cell: (info) => <RelativeTime timestamp={info.getValue()} />,
    sortingFn: 'datetime',
  }),
  col.accessor('status', {
    header: 'Estado',
    cell: (info) => <TxStatusBadge status={info.getValue()} />,
  }),
])
```

---

## Decision Tree

```
¿Los usuarios necesitan ordenar, filtrar o paginar?
  No → HTML <table> simple, sin TanStack
  Sí → ¿Cuántas filas en total?
        < 200 → manualSorting/Filtering/Pagination = true igual (server-side ready)
        ≥ 200 → manualSorting/Filtering/Pagination = true (necesario)

¿Los datos vienen de la API?
  Sí (siempre en CryptoDuels) → manual* = true, rowCount desde API
  No (datos estáticos) → manual* = false, getCoreRowModel + getSortedRowModel, etc.

¿El mismo componente <DataTable> para DuelTable y TransactionTable?
  Sí → genérico con <TData>, los tipos concretos van en columns.tsx de cada dominio
```

---

## Anti-Patterns

| Anti-pattern | Correcto |
|--------------|---------|
| `manualPagination: false` con datos de API | Siempre `true` — sin excepciones |
| Omitir `rowCount` prop | Requerido para calcular `pageCount` en manual mode |
| Resetear pagination en el mismo handler que cambia filter | Sí hacerlo — `pageIndex: 0` al cambiar filtros |
| `getCoreRowModel` sin los otros row models | `getCoreRowModel()` siempre presente; en manual mode no necesitas los otros |
| Mezclar `table.FlexRender` (v9 API) | Usar `flexRender` importado de `@tanstack/react-table` |
| `useReactTable` → `useTable` (v9 API) | `useReactTable` — v8 stable |
| Column defs en el mismo archivo del componente tabla | Separar en `columns.tsx` — las defs no son JSX puro y crecen |
| `enableSorting: true` sin `onSortingChange` | Siempre pasar `onSortingChange` cuando sorting está habilitado |
| Hex literals en celdas (`className="text-[#999]"`) | Token: `className="text-foreground-muted"` |
