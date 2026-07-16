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
pnpm add @tanstack/react-table
npx shadcn@latest add table  # HTML shell only — no logic
```

Use **v8 stable API**. Do NOT use v9/alpha API (`useTable`, `tableFeatures`, `createCoreRowModel`).

> **Estado de v9 (verificado 2026-07-16):** v9 en **beta** (`9.0.0-beta.52`). Proyecto se queda en v8 (`@tanstack/react-table@^8.21.3`).
>
> **Deltas v9 desde beta.12** (sin impacto en v8 crypto, referencia futura):
> - **Beta.48**: Aggregation overhaul como feature standalone (`rowAggregationFeature`)
> - **Beta.47**: Nuevas filter/sort/aggregation FNs, improved import patterns
> - **Beta.44**: Batch row selection
> - **Beta.43**: `table.getRowDisplayIndex()` (índice visible, no raw)
> - **Beta.45**: Paginación resets auto a primera página
> - **Beta.50**: Fix sub-rows en aggregate context
> - **Beta.52**: Fix performance en aggregation
> - `columnGroups` renombrado a `headerGroups` en ejemplos
> - `features` público, `useReactTable` → `useTable`, row models dentro de `tableFeatures()`

## Column Definitions

Use `createColumnHelper<TData>()` for type-safe columns. Three types: **accessor**, **display**, **group**.

```typescript
const col = createColumnHelper<DuelRecord>()

export const duelColumns = col.columns([
  col.accessor('game', { header: 'Juego', cell: (info) => <GameIcon game={info.getValue()} /> }),
  col.accessor('entryAmount', { header: 'Entrada', cell: (info) => <UsdcAmount value={info.getValue()} />, sortingFn: 'alphanumeric' }),
  col.accessor('result', { header: 'Resultado', cell: (info) => <ResultBadge result={info.getValue()} />, filterFn: 'equals' }),
  col.display({ id: 'tx', header: 'TX', cell: (info) => <TxLink txHash={info.row.original.txHash} /> }),
])
```

Wrap in `col.columns([...])` for better inference — never export a raw array.

## Basic Table Component

shadcn `<Table>` renders HTML. TanStack `useReactTable` owns all state logic.

```typescript
export function DataTable<TData>({
  columns, data, rowCount,
  sorting, onSortingChange, columnFilters, onColumnFiltersChange,
  pagination, onPaginationChange,
}: DataTableProps<TData>) {
  const table = useReactTable({
    data, columns, rowCount,
    state: { sorting, columnFilters, pagination },
    onSortingChange, onColumnFiltersChange, onPaginationChange,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualFiltering: true,
    manualPagination: true,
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
                  {!h.isPlaceholder && flexRender(h.column.columnDef.header, h.getContext())}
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
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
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

## React Compiler Compatibility (CRITICAL)

`useReactTable` returns a stable object whose methods read mutable internal state — React Compiler memoizes the render and the table silently stops reacting to changes in production.

**Mandate**: Every component that calls `useReactTable` MUST declare `'use no memo'` as the FIRST statement inside the function body.

Enforced by invariant test: `src/shared/ui/react-table-compiler-optout.test.ts`.

## Sorting & Filtering & Pagination

Always `manualSorting: true`, `manualFiltering: true`, `manualPagination: true`.

```typescript
// State in parent page
const [sorting, setSorting] = useState<SortingState>([{ id: 'resolvedAt', desc: true }])
const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 20 })

// Map to API params
const sortParam = sorting[0] ? `${sorting[0].desc ? '-' : ''}${sorting[0].id}` : '-resolvedAt'
```

**Pagination controls**: prev/next buttons with `table.previousPage()` / `table.nextPage()`, disabled via `table.getCanPreviousPage()` / `table.getCanNextPage()`.

**Filtering**: Use faceted selects outside the table (not inline inputs). Reset `pageIndex: 0` when filters change.

## Virtualization (> 500 filas)

TanStack Table NO includes virtualization. Use `@tanstack/react-virtual` (installed: `^3.14.6`, virtual-core `3.17.4`).

| Tabla | Virtualizar |
|------|---|
| `DuelTable`, `TransactionTable` (paginated 20/page) | NO |
| `LeaderboardTable` (> 200 rows) | SÍ |
| `LobbyPlayerList` (> 500) | SÍ |

### Fixed height pattern (recommended)

```tsx
const rowVirtualizer = useVirtualizer({
  count: rows.length,
  getScrollElement: () => parentRef.current,
  estimateSize: () => 48,
  overscan: 10,
})

return (
  <div ref={parentRef} className="h-[600px] overflow-auto"
       style={{ contain: 'strict', overflowAnchor: 'none' }}>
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

**Rules**: `<div>` with flex (not `<table>` — `position: absolute` breaks native `<tr>/<td>` layout). Virtualize over TanStack's already-sorted/filtered `rows`. **DO NOT mix virtualization + pagination**.

> **v3.13.13+ (ahora `3.14.6` / core `3.17.4`):** `getTotalSize()` auto-updates cuando `count` cambia — crítico para reseteos de filtro.
> - **v3.14.x** (v-core `3.17.x`): Multi-lane virtualization performance (agO(lanes) shortest-lane lookup), gap option changes invalidan measurements, iOS gesture state reset en `cleanup()`. `scrollToIndex` con dynamic height fixed (v3.13.13+).

## Advanced Features (v8.14+)

### Column Pinning

```typescript
const table = useReactTable({
  enableColumnPinning: true,
  initialState: { columnPinning: { left: ['game'], right: ['tx'] } },
})
```

Apply `getCommonPinningStyles(column)` to `<th>` and `<td>`. Requires `border-collapse: separate`.

### Column Resizing — performant pattern

`column.getSize()` in each cell causes lag. Official pattern:
1. `useMemo` over `columnSizingInfo` + `columnSizing` → CSS vars `--header-{id}-size` / `--col-{id}-size`
2. Inject vars in wrapper with `style={{ ...columnSizeVars }}`
3. Each cell uses `width: calc(var(--col-{id}-size) * 1px)`
4. `MemoizedTableBody` with `data` reference comparison

Use `columnResizeMode: 'onEnd'` (default); `'onChange'` only with CSS vars pattern active.

### Custom Features (`_features`)

Extend table instance with custom features via `_features` option. Define `getInitialState`, `createTable`, and declare types via module augmentation.

## TanStack Query Integration

Table state drives query keys. When state changes, React Query refetches automatically.

```typescript
export function useDuelTableQuery(sorting, columnFilters, pagination) {
  const sortParam = sorting[0] ? `${sorting[0].desc ? '-' : ''}${sorting[0].id}` : '-resolvedAt'
  const gameFilter = columnFilters.find((f) => f.id === 'game')?.value as string | undefined

  return useQuery({
    queryKey: ['duels', 'history', { sort: sortParam, game: gameFilter },
      { page: pagination.pageIndex, pageSize: pagination.pageSize }],
    queryFn: () => fetchDuelHistory({ sort: sortParam, game: gameFilter, page: pagination.pageIndex, pageSize: pagination.pageSize }),
    placeholderData: (prev) => prev,
    staleTime: 30_000,
  })
}
```

Compose: page component owns all state, resets `pageIndex: 0` on sort/filter changes, calls query hook, renders `<TableSkeleton>` during `isPending`.

## CryptoDuels Tables

### DuelTable
`history/ui/duel-table/` — columns: `game` | `opponentAddress` | `entryAmount` | `result` | `resolvedAt` | `tx`. Features: sorting + filtering + pagination (20/page).

### TransactionTable
`wallet/balance/` — simpler. Columns: `type` | `description` | `amount` | `timestamp` | `status`. Sorting by date only.

## Decision Tree

```
¿Ordenar, filtrar o paginar?
  No → HTML <table> simple
  Sí → ¿Datos de API? → manual* = true, rowCount desde API
       ¿Mismo <DataTable> para varias tablas? → genérico con <TData>
```

## Anti-Patterns

| Anti-pattern | Correcto |
|--------------|---------|
| `manualPagination: false` con datos de API | Siempre `true` |
| Omitir `rowCount` prop | Requerido para `pageCount` |
| Resetear pagination en handler de filter | Sí hacerlo — `pageIndex: 0` |
| `useReactTable` → `useTable` (v9 API) | `useReactTable` — v8 stable |
| Column defs en mismo archivo del componente | Separar en `columns.tsx` |
| Hex literals en celdas | Token: `text-foreground-muted` |
| `column.getSize()` en cada celda | CSS vars + `useMemo` |
| Virtualización sin `contain: 'strict'` | Añadir `style={{ contain: 'strict', overflowAnchor: 'none' }}` |
| `ref` callback sin `data-index` | Siempre `data-index={vRow.index}` |
| useReactTable sin `use no memo` | PRIMERA instruccion dentro del componente |

> Verificado: 2026-07-16 — @tanstack/react-table v8.21.3 (latest stable v8), v9 beta.52 (aggregation overhaul, batch selection, display index), @tanstack/react-virtual ^3.14.6 (virtual-core 3.17.4: multi-lane perf, iOS gesture fix), React Compiler incompatibility confirmed (PR #31820).
