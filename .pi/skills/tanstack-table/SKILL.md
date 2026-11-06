---
name: tanstack-table
description: TanStack Table v9 headless data table for CryptoDuels — column definitions, sorting, filtering, pagination, virtualization, shadcn/ui integration, server-side patterns, TanStack Query coordination, tree-shaking (9.2.8+). Triggers on useTable, createColumnHelper, columnDef, DataTable, manualPagination, manualSorting, tableFeatures, useVirtualizer, tanstack table, data table, column definitions, row model, header groups, DuelTable, TransactionTable, LeaderboardTable, LobbyPlayerList, table sorting, table filtering, table pagination, table virtualization.
scope: frontend
auto_invoke:
  - "Use when relevant: TanStack Table v9 headless data table for CryptoDuels — column definitions, sorting, filtering, pagination, virtualization, shadcn/ui integration, server-side patterns, TanStack Query coordination, tree-shaking (9.2.8+)"
---

# TanStack Table v9 — CryptoDuels Integration

## Setup

```bash
pnpm add @tanstack/react-table
npx shadcn@latest add table  # HTML shell only — no logic
```

v9.3.1 stable. `useReactTable` (v8) is gone — `useTable` is the v9 API.

> **TanStack Intent (v9+):** `npx @tanstack/intent@latest install` — provee skills versionadas para AI coding agents (Claude Code, Cursor, Copilot). Misma versión que `@tanstack/react-table` instalado.

> **Verificado 2026-10-20:** @tanstack/react-table 9.3.1 (latest stable). Pin en `apps/web/package.json`: `^9.0.0`. Upgrade 9.2.4→9.3.1 patch-safe — solo entradas *Patch* entre ambas versiones (tree-shaking improvements + .d.ts fix); toda la guía de API v9 de esta skill sigue vigente. Fuentes: [table-core CHANGELOG](https://raw.githubusercontent.com/TanStack/table/main/packages/table-core/CHANGELOG.md).

## Features Pattern (BREAKING — v9 core)

Every table must declare its features via `tableFeatures()`. Only registered features are bundled.

```tsx
import { tableFeatures, rowSortingFeature, rowPaginationFeature, createSortedRowModel, createPaginatedRowModel, sortFns } from '@tanstack/react-table'

const features = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns,
})
```

**Shortcut:** `stockFeatures` bundles all features (v8-like behavior, larger bundle).

| Feature | Import Name |
|---------|-------------|
| Column Faceting | `columnFacetingFeature` |
| Column Filtering | `columnFilteringFeature` |
| Column Grouping | `columnGroupingFeature` |
| Column Ordering | `columnOrderingFeature` |
| Column Pinning | `columnPinningFeature` |
| Column Resizing | `columnResizingFeature` |
| Column Sizing | `columnSizingFeature` |
| Column Visibility | `columnVisibilityFeature` |
| Global Filtering | `globalFilteringFeature` |
| Row Aggregation | `rowAggregationFeature` |
| Row Expanding | `rowExpandingFeature` |
| Row Pagination | `rowPaginationFeature` |
| Row Pinning | `rowPinningFeature` |
| Row Selection | `rowSelectionFeature` |
| Row Sorting | `rowSortingFeature` |

### v8 → v9 Row Model Mapping

| v8 Option | v9 `tableFeatures` Slot | v9 Factory |
|-----------|------------------------|------------|
| `getCoreRowModel()` | automatic | not needed |
| `getFilteredRowModel()` | `filteredRowModel` | `createFilteredRowModel()` |
| `getSortedRowModel()` | `sortedRowModel` | `createSortedRowModel()` |
| `getPaginationRowModel()` | `paginatedRowModel` | `createPaginatedRowModel()` |
| `getExpandedRowModel()` | `expandedRowModel` | `createExpandedRowModel()` |
| `getGroupedRowModel()` | `groupedRowModel` | `createGroupedRowModel()` |
| `getFacetedRowModel()` | `facetedRowModel` | `createFacetedRowModel()` |

### Row Model Behavioral Notes (9.2.x)

- **9.2.3:** hierarchical filtered `flatRows` are now parent-first in both filtering modes; grouped and downstream worker `flatRows` emit parent-first preorder; filter metadata is preserved on cloned rows; nested data round-trips correctly through worker-backed row models ([#6568](https://github.com/TanStack/table/pull/6568), [#6576](https://github.com/TanStack/table/pull/6576)). Relevant when rendering tree/grouped tables from `getFlatRowModel()` order.
- **9.2.4:** stale worker results can no longer crash the table — missing core rows are skipped when rebuilding a worker row-model payload ([#6561](https://github.com/TanStack/table/pull/6561)). Only matters if CryptoDuels adopts worker-backed row models; current server-side `manual*` tables are unaffected.

### Tree-Shaking Improvements (9.2.8 + 9.3.1)

- **9.2.8** ([#6623](https://github.com/TanStack/table/pull/6623)): importing one built-in `filterFn_*`, `sortFn_*`, or `aggregationFn_*` now bundles only that function instead of its whole module. Core row model, header building, and filtered/sorted/grouped row models no longer import code from features a table doesn't register — minimal table is ~0.6 kB (brotli) smaller. Added `table.autoResetSorting()`. Devtools Features panel now shows measured minified+brotli sizes.
- **9.3.1** ([#6626](https://github.com/TanStack/table/pull/6626)): core no longer bundles column ordering, column pinning, or row expanding code used for leaf/header/display order — minimal table ~0.27 kB (brotli) smaller. Features no longer bundle code from other features a table doesn't register (column sizing/ordering/cell selection without pinning/visibility, pinning without visibility, row pinning without expanding, paginated model without expanding, faceted unique/min/max without global filtering). Memoized row/column/header/cell APIs allocate less (no unnecessary `onAfterUpdate` wrapper). Devtools sizes regenerated.
- **9.2.6** ([#6611](https://github.com/TanStack/table/pull/6611)): Intent skills refactored into smaller entry points. If using `npx @tanstack/intent@latest install`, replace retired feature/composition IDs with their owning entry points.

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
- `filterFn: 'equals'` uses built-in `filterFn_equals`
- `col.columns([...])` still works — preserves variadic tuple types for per-column TValue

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

## React Compiler Compatibility (INTEGRATED IN v9)

v9 is built on TanStack Store — no `'use no memo'` needed. The table re-renders reactively under the React Compiler by default. For fine-grained optimization use one of:

- **`table.Subscribe`** — selector over multiple state slices:
  ```tsx
  <table.Subscribe selector={(state) => ({ sorting: state.sorting, pagination: state.pagination })}>
    {({ sorting, pagination }) => <div>Page {pagination.pageIndex + 1}</div>}
  </table.Subscribe>
  ```

- **`table.atoms.<slice>`** — per-slice atom subscription:
  ```tsx
  import { useSelector } from '@tanstack/react-store'
  const pagination = useSelector(table.atoms.pagination)
  ```

## Sorting & Filtering & Pagination

Always `manualSorting: true`, `manualFiltering: true`, `manualPagination: true` for server-side tables.

```tsx
// State in parent page
const [sorting, setSorting] = useState<SortingState>([{ id: 'resolvedAt', desc: true }])
const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 20 })

// Access via table.state (default selector returns full state)
const { sorting, pagination } = table.state

// Map to API params
const sortParam = sorting[0] ? `${sorting[0].desc ? '-' : ''}${sorting[0].id}` : '-resolvedAt'
```

**Pagination controls:** prev/next buttons with `table.previousPage()` / `table.nextPage()`, disabled via `table.getCanPreviousPage()` / `table.getCanNextPage()`.

**Filtering:** Use faceted selects outside the table (not inline inputs). Reset `pageIndex: 0` when filters change.

## Virtualization (> 500 rows)

TanStack Table NO includes virtualization. Use `@tanstack/react-virtual` (installed: `^3.14.10`, virtual-core `3.17.8`).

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

**Rules:** `<div>` with flex (not `<table>` — `position: absolute` breaks native `<tr>/<td>` layout). Virtualize over TanStack's already-sorted/filtered `rows`. **DO NOT mix virtualization + pagination.**

> **v3.13.13+ (ahora `3.14.10` / core `3.17.8`):** `getTotalSize()` auto-updates cuando `count` cambia — crítico para reseteos de filtro. [react-virtual@3.14.10 release](https://github.com/TanStack/virtual/releases/tag/%40tanstack%2Freact-virtual%403.14.10)
> - **v3.14.x** (v-core `3.17.x`): Multi-lane virtualization performance, gap option changes, iOS gesture state reset, `scrollToIndex` with dynamic height fixed.

## Advanced Features (v9)

### Column Pinning

```tsx
const features = tableFeatures({
  columnPinningFeature,
})

const table = useTable({
  features,
  initialState: { columnPinning: { start: ['game'], end: ['tx'] } },
})
```

Apply `getCommonPinningStyles(column)` to `<th>` and `<td>`. Requires `border-collapse: separate`.

> **v9:** `left`/`right` → `start`/`end` (logical layout terms). `enablePinning` → `enableColumnPinning` + `enableRowPinning` (separate).

### Column Resizing

v9 splits column sizing and resizing into two features:

```tsx
import { columnSizingFeature, columnResizingFeature } from '@tanstack/react-table'

const features = tableFeatures({
  columnSizingFeature,
  columnResizingFeature, // Only if you need interactive drag-to-resize
})
```

State: `columnResizingInfo` (v8) → `columnResizing` (v9). Options: `onColumnSizingInfoChange` → `onColumnResizingChange`.

### Column Resizing — performant pattern

`column.getSize()` in each cell causes lag. Official pattern:
1. `useMemo` over `columnResizing` → CSS vars `--header-{id}-size` / `--col-{id}-size`
2. Inject vars in wrapper with `style={{ ...columnSizeVars }}`
3. Each cell uses `width: calc(var(--col-{id}-size) * 1px)`
4. `MemoizedTableBody` with `data` reference comparison

Use `columnResizeMode: 'onEnd'` (default); `'onChange'` only with CSS vars pattern active.

### Composable Tables (`createTableHook`)

When multiple tables share the same features, define once:

```tsx
// hooks/table.ts
import { createTableHook, tableFeatures, rowSortingFeature, rowPaginationFeature, createSortedRowModel, createPaginatedRowModel, sortFns } from '@tanstack/react-table'

const features = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns,
})

export const { useAppTable, createAppColumnHelper } = createTableHook({ features })
```

Usage:
```tsx
const { useAppTable, createAppColumnHelper } = createTableHook({ features })
const col = createAppColumnHelper<DuelRecord>()
const table = useAppTable({ columns, data })
```

## TanStack Query Integration

Table state drives query keys. When state changes, React Query refetches automatically.

```tsx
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
       ¿Múltiples tablas con config compartida? → createTableHook
```

## Anti-Patterns

| Anti-pattern | Correcto |
|--------------|---------|
| `manualPagination: false` con datos de API | Siempre `true` |
| Omitir `rowCount` prop | Requerido para `pageCount` |
| Resetear pagination en handler de filter | Sí hacerlo — `pageIndex: 0` |
| `useReactTable` (v8 hook) | `useTable` (v9) |
| `features` no definido | `tableFeatures({ ... })` obligatorio |
| Destructurar `row.getValue` fuera del instance | `row.getValue('id')` siempre |
| `sortingFn` en columnDef | `sortFn` (v9) |
| `left`/`right` en pinning | `start`/`end` (v9) |
| Column defs en mismo archivo del componente | Separar en `columns.tsx` |
| Hex literals en celdas | Token: `text-foreground-muted` |
| `column.getSize()` en cada celda | CSS vars + `useMemo` |
| Virtualización sin `contain: 'strict'` | Añadir `style={{ contain: 'strict', overflowAnchor: 'none' }}` |
| `ref` callback sin `data-index` | Siempre `data-index={vRow.index}` |

> Actualizado 2026-11-05: `@tanstack/react-table` **9.3.1** sigue siendo el latest y coincide con el proyecto (`^9.3.1`) — sin cambios [verified] https://registry.npmjs.org/@tanstack/react-table.

> Verificado 2026-10-20 — @tanstack/react-table 9.3.1 (latest stable; 9.2.4→9.3.1 patch-safe, tree-shaking improvements across 9.2.8 #6623 #6626 + .d.ts TS2883 fix #6620 + Intent skills refactor 9.2.6 #6611; parent-first hierarchical/grouped `flatRows` + filter-metadata preservation + nested-data round-trip in 9.2.3 #6568 #6576, stale worker row-model crash fix in 9.2.4 #6561), @tanstack/react-virtual ^3.14.10 (virtual-core 3.17.8: multi-lane perf, iOS gesture fix), v9 React Compiler compatible natively (built on TanStack Store), useReactTable → useTable (hook rename), features pattern mandatory (tableFeatures), sortingFn → sortFn (column def), left/right → start/end (pinning), columnSizing/columnResizing split, TanStack Intent `npx @tanstack/intent@latest install` for AI coding agents (v9+).