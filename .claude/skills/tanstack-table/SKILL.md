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
# shadcn Table component (HTML shell only — no logic)
pnpm dlx shadcn@latest add table
```

Use **v8 stable** API throughout. Do NOT use v9/alpha API (`useTable`, `tableFeatures`, `createCoreRowModel`).

> **Estado de v9 (verificado 2026-05-29):** alpha `9.0.0-alpha.49` (19 mayo 2026), sin fecha estable anunciada (objetivo 2025 incumplido). Cambios relevantes (NO migrar todavía): `useReactTable` → `useTable`; bundle ~6–7 kB (v8: ~15–20 kB); features tree-shakeable opt-in via `tableFeatures()`; compatibilidad nativa con React Compiler; AND/OR filtering; `useLegacyTable` bridge (deprecated, solo migración incremental). Quedarse en `@tanstack/react-table@^8.21.3` hasta estable.

---

## React Compiler Compatibility (CRITICAL — proyecto activo)

**CryptoDuels tiene `reactCompiler: true` en `next.config.ts`. TanStack Table v8 es incompatible con React Compiler** — la razón: `useReactTable()` devuelve una instancia mutable con métodos cuyas referencias cambian entre renders; el compiler no puede memorizarlos de forma segura y **salta silenciosamente la compilación del componente entero**.

Síntomas sin el fix (falla silenciosa, sin error en consola): sorting no responde (#5903), filters no actualizan UI (react#33057), pagination buttons en estado incorrecto (react#36331 — abierto abril 2026, pendiente confirmación).

**Fix obligatorio:** `'use no memo'` como primera directiva en todo componente con `useReactTable()`:

```typescript
// shared/ui/DataTable.tsx — primera línea, antes de 'use client'
'use no memo'
'use client'
import { useReactTable, ... } from '@tanstack/react-table'
```

> **Estado actual (2026-05-29):** incompatibilidad sigue sin resolver en v8. `@tanstack/react-table` y `@tanstack/react-virtual` figuran en la lista oficial de librerías incompatibles del React Compiler ([incompatible-library lint rule](https://react.dev/reference/eslint-plugin-react-hooks/lints/incompatible-library)). El compiler **auto-skip** los componentes donde detecta estas APIs — pero es silencioso; `'use no memo'` hace el comportamiento explícito y auditable. Fix nativo confirmado para v9. Solución oficial validada por React team ([PR #31820](https://github.com/facebook/react/pull/31820)). `apps/web/src/shared/ui/DataTable.tsx` sigue siendo el único punto de `useReactTable()` en el proyecto — añadir la directiva ahí es suficiente.

**Excepción `useMemo` en resizing:** el patrón CSS vars (references/advanced-patterns.md) usa `useMemo` — válido dentro de un componente con `'use no memo'` activo. No eliminar.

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

Toolbar (`duel-table-toolbar.tsx`) con `FunnelSimple` de `@phosphor-icons/react` (weight="light"). El helper `setFilter(id, value)` añade o elimina el filtro del array `columnFilters` y propaga vía `onColumnFiltersChange`. Renderiza `<GameFilterSelect>` y `<ResultFilterSelect>` como selects externos — no inputs en celdas.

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

TanStack Table NO trae virtualización built-in. Para listas largas usa `@tanstack/react-virtual` (ya instalado: `^3.13.25`).

> **v3.13.25 / core 3.15.0 (mayo 2026):** iOS Safari momentum-scroll fix (ajustes diferidos en touch — relevante con `min-h-[100dvh]`); backward-scroll jank eliminado por defecto; nuevo `takeSnapshot()` para restaurar posición al remontar (útil en leaderboard con navegación).

| Tabla | Virtualizar |
|------|---|
| `DuelTable`, `TransactionTable` (paginadas 20/page) | NO |
| `LeaderboardTable` (top 100 con scroll infinito > 200 filas en DOM) | SÍ |
| `LobbyPlayerList` (jugadores online > 500) | SÍ |

### Patrón base — altura fija (recomendado para CryptoDuels)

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
  // contain: strict y overflowAnchor: none son OBLIGATORIOS (v3.13+)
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

### Patrón dinámico — altura variable (v3.13+)

Para filas con altura variable, usa `measureElement` + `data-index` en cada fila. Ver implementación completa en `references/advanced-patterns.md`.

Claves:
- `estimateSize` debe devolver el tamaño MÁXIMO esperado
- `ref={rowVirtualizer.measureElement}` directo (no callback) + `data-index={vRow.index}` obligatorio en el nodo
- `contain: 'strict'` y `overflowAnchor: 'none'` en el contenedor scroll

> **v3.13.13:** `getTotalSize()` auto-update cuando cambia `count` — crítico al resetear filtros. **v3.13.8 regresión:** `scrollToIndex` con altura dinámica puede fallar. **v3.13.25:** iOS Safari fix + `takeSnapshot()` — ver sección virtualización.

**Reglas:** `<div>` con flex en lugar de `<table>` (`position: absolute` rompe layout nativo de `<tr>/<td>`). El row model de TanStack sigue funcionando — virtualizas sobre `rows` ya sorteado/filtrado. NO mezclar virtualización + paginación: una u otra.

---

## Características avanzadas (v8.14+)

### Custom Features (`_features`)

Desde v8.14, puedes extender el table instance con features propias usando la opción `_features`. La feature objeto define `getInitialState`, `createTable` y declara sus tipos vía module augmentation. Ver ejemplo type-safe completo en `references/advanced-patterns.md`.

```ts
const table = useReactTable({
  _features: [DensityFeature],
  columns,
  data,
  // ...
})
```

Útil para encapsular comportamiento repetido (ej: row density, row highlighting). Los tipos se extienden via module augmentation sobre `@tanstack/react-table`.

### Column Pinning (sticky)

```typescript
const table = useReactTable({
  enableColumnPinning: true,
  initialState: { columnPinning: { left: ['game'], right: ['tx'] } },
  // ...
})
```

Aplicar en cada `<th>` y `<td>` un helper `getCommonPinningStyles(column)` que calcula `position: sticky`, `left`/`right` con `getStart`/`getAfter`, `zIndex`, y sombras en los bordes izquierdo/derecho del grupo. Ver implementación completa en `references/advanced-patterns.md`.

> En CryptoDuels: considerar pin de `game` (izquierda) y `tx` (derecha) en tablas con muchas columnas en mobile landscape. Requiere `border-collapse: separate`.

### Column Resizing — patrón performant

`column.getSize()` en cada celda causa lag en tablas grandes. Patrón oficial:

1. **`useMemo`** sobre `columnSizingInfo` + `columnSizing` → genera CSS vars `--header-{id}-size` y `--col-{id}-size`
2. Inyectar las vars en el wrapper con `style={{ ...columnSizeVars }}`
3. Cada celda usa `width: calc(var(--col-{id}-size) * 1px)` — sin llamar `getSize()`
4. `MemoizedTableBody` con comparación por `data` referencia — evita re-render de filas durante drag

Ver implementación completa en `references/advanced-patterns.md`.

Usar `columnResizeMode: 'onEnd'` (default); `'onChange'` solo con el patrón CSS vars activo.

---

## TanStack Query Integration

Table state drives query keys. When state changes, React Query refetches automatically.

```typescript
// duels/components/duel-table/use-duel-table-query.ts
export function useDuelTableQuery(
  sorting: SortingState,
  columnFilters: ColumnFiltersState,
  pagination: PaginationState,
) {
  const gameFilter = columnFilters.find((f) => f.id === 'game')?.value as string | undefined
  const resultFilter = columnFilters.find((f) => f.id === 'result')?.value as string | undefined
  const sortParam = sorting[0] ? `${sorting[0].desc ? '-' : ''}${sorting[0].id}` : '-resolvedAt'

  return useQuery({
    queryKey: [
      'duels', 'history',
      { sort: sortParam, game: gameFilter, result: resultFilter },
      { page: pagination.pageIndex, pageSize: pagination.pageSize },
    ],
    queryFn: () => fetchDuelHistory({ sort: sortParam, game: gameFilter, result: resultFilter,
      page: pagination.pageIndex, pageSize: pagination.pageSize }),
    placeholderData: (prev) => prev,   // keep stale data while loading
    staleTime: 30_000,
  })
}
```

The composed `DuelHistoryTable` component (`duel-history-table.tsx`) owns all state, resets `pageIndex: 0` en los handlers de sorting y filters, llama `useDuelTableQuery`, y renderiza `<TableSkeleton>` durante `isPending` y `<DataTable>` cuando hay datos. Los handlers de sorting y filter siempre resetean `pagination.pageIndex` a 0 antes de propagar el cambio al query key.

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

Columns: `type` | `description` | `amount` (signed, alphanumeric sort) | `timestamp` (datetime sort) | `status`

Features: sorting (date) only. No filtering, no pagination (short list). Mismo patrón genérico `<DataTable>` que DuelTable, columnas concretas en `columns.tsx`.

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
| `column.getSize()` en cada celda durante resize | CSS vars + `useMemo` sobre `columnSizingInfo` — ver sección Características avanzadas |
| Virtualización sin `contain: 'strict'` en el scroll container | Añadir `style={{ contain: 'strict', overflowAnchor: 'none' }}` — previene layout thrash |
| `ref={el => el && rowVirtualizer.measureElement(el)}` sin `data-index` | Siempre añadir `data-index={vRow.index}` — sin él, `measureElement` no puede asociar la medición |
| Mezclar virtualización + `scrollToIndex` en v3.13.8 con altura dinámica | Usar v3.13.13+ — tiene fix para `getTotalSize()` desincronizado al cambiar `count` |
| Componente con `useReactTable()` sin `'use no memo'` (proyecto tiene React Compiler activo) | Añadir `'use no memo'` como primera directiva — el compiler puede auto-skip silenciosamente, pero hacerlo explícito evita comportamiento sorpresivo. `@tanstack/react-table` está en la lista oficial de librerías incompatibles (react#36331, mayo 2026) |
| `npm install` / `npx` para instalar TanStack Table | Siempre `pnpm add` / `pnpm dlx` — proyecto usa pnpm exclusivamente |
