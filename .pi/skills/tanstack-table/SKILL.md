---
name: tanstack-table
description: TanStack Table v9 headless data table for CryptoDuels — column definitions, sorting, filtering, pagination, virtualization, shadcn/ui integration, server-side patterns, TanStack Query coordination, tree-shaking (9.2.8+), React Compiler + nested-component Subscribe/useSelector, ESM-only builds. Triggers on useTable, createColumnHelper, columnDef, DataTable, manualPagination, manualSorting, tableFeatures, stockFeatures, coreRowModelsFeature, autoResetPageIndex, Subscribe, useSelector, useVirtualizer, tanstack table, data table, column definitions, row model, header groups, DuelTable, TransactionTable, LeaderboardTable, LobbyPlayerList, table sorting, table filtering, table pagination, table virtualization.
scope: frontend
auto_invoke:
  - "Use when relevant: TanStack Table v9 headless data table for CryptoDuels — column definitions, sorting, filtering, pagination, virtualization, shadcn/ui integration, server-side patterns, TanStack Query coordination, tree-shaking (9.2.8+), React Compiler + nested-component Subscribe/useSelector, ESM-only builds"
---

# TanStack Table v9 — CryptoDuels Integration

## Setup

```bash
pnpm add @tanstack/react-table
pnpm dlx shadcn@latest add table  # HTML shell only — no logic
```

v9.3.1 es el `latest` de `@tanstack/react-table` y `table-core` (2026-10-12) y coincide con el pin del proyecto, `@tanstack/react-table@^9.3.1` en `apps/web/package.json`. La release 9.3.2 (2026-11-14) solo publica devtools y adapters svelte/solid/angular/ember — no toca react-table ni table-core, así que el pin **NO está desfasado**. `useReactTable` (v8) ya no existe — `useTable` es la API v9. ([releases](https://github.com/TanStack/table/releases), [npm registry](https://registry.npmjs.org/@tanstack/react-table))

**ESM-only.** V9 eliminó UMD y CJS y publica ES2022 sin `src` ni source maps. Correcto para `apps/web` (Next.js App Router) y para Vitest/Node 24 por ESM; un `require('@tanstack/react-table')` en cualquier sitio es un break inmediato. ([migrating guide §7](https://tanstack.com/table/latest/docs/framework/react/guide/migrating))

> **TanStack Intent (v9+):** `pnpm dlx @tanstack/intent@latest install` añade un bloque `intent-skills` en `AGENTS.md` para que el agente cargue el `SKILL.md` que la propia librería publica dentro del paquete, en `node_modules/@tanstack/<paquete>/skills/<skill>/SKILL.md`. Carga manual: `pnpm dlx @tanstack/intent@latest load @tanstack/table-core#table-features`. Los skills suben de versión con el paquete — no hay que re-ejecutar el CLI tras un `pnpm update`. ([Agent Skills guide](https://tanstack.com/table/latest/docs/agent-skills))

## Features Pattern (BREAKING — v9 core)

Every table must declare its features via `tableFeatures()`. Only registered features are bundled.

```tsx
const features = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric }, // register only what columns reference
})
```

Register individual `*Fn_*` functions, not the wholesale registries (deprecated in v9).

**Shortcut:** `stockFeatures` bundles all features (v8-like behavior, larger bundle). It does **not** include the core row model — see [CryptoDuels Tables](#cryptoduels-tables).

Detalle: references/features-catalog.md — tabla de las 15 features, mapeo v8 → v9 de row models, deprecaciones y declaración completa.

## Column Definitions

Use `createColumnHelper<typeof features, TData>()` for type-safe columns, wrapped in `col.columns([...])` for better inference — never export a raw array.

Key v9 changes from v8:
- `sortingFn` → `sortFn` in column defs
- `filterFn: 'equals'` uses built-in `filterFn_equals` (register it: `filterFns: { equals: filterFn_equals }`)
- `ColumnDef` takes the features first: `ColumnDef<typeof features, TData, any>`. The third `any` is required for heterogeneous column arrays — see [CryptoDuels Tables](#cryptoduels-tables).

Detalle: references/component-examples.md — column defs de `DuelTable` y shell completo del componente.

## Basic Table Component

shadcn `<Table>` renders HTML. TanStack `useTable` owns all state logic. Render cells with `<table.FlexRender cell={cell} />` (v9 component) or `flexRender(cell.column.columnDef.cell, cell.getContext())` (backward compatible).

Detalle: references/component-examples.md

## React Compiler Compatibility (v9 — first compiler-compatible version)

V9 is built on TanStack Store, so no `'use no memo'` is needed. v8's `useReactTable` was interior-mutable: the compiler could cache a method call against an unchanged table reference and render stale. `apps/web` compiles with React Compiler active, and `apps/web/src/shared/ui/react-table-compiler-optout.test.ts` fails if a production component re-adds the directive. Source: [React Compiler guide](https://tanstack.com/table/latest/docs/framework/react/guide/react-compiler).

**`useMemo`/`useCallback` are not required for `columns` or `data`** — build them inline, the compiler stabilizes the references. They are still *identities* the table compares to decide when to rebuild columns and row models: if the compiler skips the component, a fresh array every render costs recalculation or triggers automatic state resets. Never delete existing memoization without knowing why it is there.

### The trap: nested components that only receive Table objects

`table`, `row`, `cell`, `column` and `header` keep the same reference across state changes, so a compiled child whose only prop is one of them can be skipped — `row.getIsSelected()`, `column.getIsSorted()`, `column.getIsPinned()`, `cell.getValue()`, `header.column.getCanSort()` go stale. The fix is a subscription **inside** the child, on the narrowest slice it reads:

```tsx
import { Subscribe } from '@tanstack/react-table'

function ResultCell({ row }: { row: Row<typeof features, DuelRecord> }) {
  return (
    <Subscribe
      source={row.table.atoms.rowSelection}
      selector={(selection) => selection[row.id]}
    >
      {(selected) => <Checkbox checked={!!selected} onChange={row.getToggleSelectedHandler()} />}
    </Subscribe>
  )
}
```

Wrapping `<ResultCell row={row} />` in a `Subscribe` at the parent does **not** work — the child still receives the same `row` prop and can still be reused. Either subscribe inside the child, or pass the selected value down as a prop and render from that prop. Calling `useSelector` only to force a render is not enough either.

Inside a cell/header render context `table` is the **core** table, so `table.Subscribe` does not exist there: import the standalone `Subscribe` and pass `table.store` or a `table.atoms.*` source.

### External data changes are invisible to selectors

A `Subscribe` selector cannot see a refetch or a WebSocket push: replacing `data` changes no state slice, so `table.getRowModel()` returns new rows with nothing to trigger the update. That is the normal CryptoDuels path (`useDuelTableQuery` refetch, worker pushing `DuelResolved`). Two safe options: pass `data` (or the rows you render) as a prop alongside the core `table`, or read the table through `<table.AppTable>` + `useTableContext()`, which hands out a new value whenever the owner renders with new options. Before 9.3.1 this second path was broken: the `AppTable` context did not refresh under a cached (React Compiler, `useMemo`, `memo`) element, so replacing `data` left stale rows — fixed in [#6631](https://github.com/TanStack/table/pull/6631) (9.3.1, `react-table`).

### Owner-level subscriptions

- **`table.Subscribe`** — selector over several state slices, when `table` is the React-facing value returned by `useTable`: `<table.Subscribe selector={(state) => ({ sorting: state.sorting, pagination: state.pagination })}>{({ pagination }) => …}</table.Subscribe>`
- **`table.atoms.<slice>`** — per-slice from any component: `useSelector(table.atoms.pagination)` (`@tanstack/react-store`).

Do not add a subscription to every cell by default. Add one where a nested component reads state its props do not carry, or where profiling shows moving the update lower helps.

## Sorting & Filtering & Pagination

Always `manualSorting: true`, `manualFiltering: true`, `manualPagination: true` for server-side tables. Table state lives in the parent page and drives the API params and query keys; reset `pageIndex: 0` on sort/filter change. Pagination via `table.previousPage()` / `table.nextPage()` disabled by `getCanPreviousPage()` / `getCanNextPage()`. Filtering with faceted selects outside the table (not inline inputs).

Detalle: references/query-integration.md

## Virtualization (> 500 rows)

TanStack Table NO includes virtualization. Use `@tanstack/react-virtual` (project pin: `^3.14.26` → `virtual-core 3.19.11`, el `latest` de hoy).

| Tabla | Virtualizar |
|------|---|
| `DuelTable`, `TransactionTable` (paginated 20/page) | NO |
| `LeaderboardTable` (> 200 rows) | SÍ |
| `LobbyPlayerList` (> 500) | SÍ |

**Rules:** `<div>` with flex (not `<table>` — `position: absolute` breaks native `<tr>/<td>` layout). Virtualize over TanStack's already-sorted/filtered `rows`. Scroll container: `contain: 'strict'` + `overflowAnchor: 'none'`. **DO NOT mix virtualization + pagination.** `data-index={vRow.index}` on every row.

Detalle: references/virtualization.md — patrón de altura fija, `measureElement` para altura dinámica en `advanced-patterns.md`, y los fixes de virtual-core 3.19.9–3.19.11 (ResizeObserver loop, viewport hold al encoger, `scrollToIndex` con medidas vivas) que importan cuando filtros y push WS cambian el tamaño de la lista.

## Advanced Features (v9)

**Column Pinning** — `columnPinningFeature`; `initialState: { columnPinning: { start: ['game'], end: ['tx'] } }`; apply `getCommonPinningStyles(column)` to `<th>` and `<td>`; requires `border-collapse: separate`. v9 renames `left`/`right` → `start`/`end` (logical layout terms) and splits `enablePinning` into `enableColumnPinning` + `enableRowPinning`.

**Column Resizing** — v9 splits sizing and resizing: register `columnSizingFeature` and `columnResizingFeature` (the latter only for interactive drag-to-resize). State `columnResizingInfo` → `columnResizing`; option `onColumnSizingInfoChange` → `onColumnResizingChange`.

The performant pattern is CSS vars, never `column.getSize()` per cell: build the `--header-{id}-size` / `--col-{id}-size` map **inline** (React Compiler memoizes it, the repo forbids `useMemo`), inject it on the wrapper, cells read `calc(var(--col-{id}-size) * 1px)`, and the body is its own component. Use `columnResizeMode: 'onEnd'` (default); `'onChange'` only with the CSS vars pattern active.

> The v8 recipe ended with `React.memo(MemoizedTableBody, prev.data === next.data)`. With the compiler that wrapper is unnecessary — and worse, a body whose only prop is the stable core `table` can be *skipped*, so it will not repaint when sizing changes. Give the body an explicit `Subscribe` over `columnResizing`/`columnSizing` and pass `data` as a prop when the rows come from a refetch or WS push.

**Composable Tables (`createTableHook`)** — when multiple tables share the same features, define `useAppTable`/`createAppColumnHelper` once.

Detalle: references/advanced-patterns.md — implementación sticky completa de pinning, CSS vars de resizing con el body dividido, y custom features tipadas.

## TanStack Query Integration

Table state drives query keys, so a state change refetches automatically. Page component owns all state, resets `pageIndex: 0` on sort/filter changes, calls the query hook, renders `<TableSkeleton>` during `isPending`.

Detalle: references/query-integration.md

## CryptoDuels Tables

### What the shared `DataTable` already does (`apps/web/src/shared/ui/DataTable.tsx`)

Copy these four decisions instead of rediscovering them:

1. **`stockFeatures` alone is not enough.** It has sorting, filtering, pagination, pinning… but **not** the core row model, so `table.getRowModel()` throws at runtime. Merge: `const DATASET_FEATURES = { ...stockFeatures, ...coreRowModelsFeature } as typeof stockFeatures`.
2. **`autoResetPageIndex: false`.** With fully controlled pagination the parent passes a freshly sliced array every render; the auto-reset reads that as a data change, re-enters `onPaginationChange` and pins the component in an endless update cycle (observed: pagination frozen while the page still renders).
3. **`manualSorting` / `manualPagination` / `manualFiltering: true`** — always, from day one.
4. **Column type is 3-generic:** `ColumnDef<typeof stockFeatures, TData, any>`. The third parameter must be `any` for heterogeneous column arrays (mixed accessor value types) — `apps/web/src/history/ui/duel-columns.tsx` carries the `biome-ignore` for exactly this reason.

### DuelTable
`history/ui/duel-columns.tsx` — columns: `game` | `opponentAddress` | `entryAmount` | `result` | `resolvedAt` | `tx`. Features: sorting + filtering + pagination (20/page). Column defs live in their own file, not next to the component.

### TransactionTable
`wallet/balance/transaction-columns.tsx` — simpler. Columns: `type` | `description` | `amount` | `timestamp` | `status`. Sorting by date only.

### LeaderboardTable / LobbyPlayerList (virtualized)
Not implemented yet. When they ship: `manual*` only on the paginated path, `useVirtualizer` above ~200 rows, and remember the WS caveat — a leaderboard row pushed over the socket will not repaint a body that only receives the core `table`; pass `data` or subscribe inside.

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
|--------------|----------|
| `manualPagination: false` con datos de API | Siempre `true` |
| Omitir `rowCount` prop | Requerido para `pageCount` |
| Confiar en el auto-reset para volver a la página 1 | `pageIndex: 0` en el handler **y** `autoResetPageIndex: false` |
| `useReactTable` (v8 hook) | `useTable` (v9) |
| `features` no definido | `tableFeatures({ ... })` obligatorio |
| `stockFeatures` solo | Fusionar con `coreRowModelsFeature` o `getRowModel()` falla en runtime |
| Paginación controlada con `autoResetPageIndex` por defecto | `autoResetPageIndex: false` |
| `useMemo`/`useCallback` para estabilizar `columns`/`data` | Inline; React Compiler los memoiza |
| `'use no memo'` en un componente de tabla | Nada — v9 es compatible con el compiler |
| Hijo compilado que recibe solo `row`/`cell`/`column` y lee estado del objeto | `Subscribe` **dentro** del hijo, sobre la slice mínima |
| `table.Subscribe` en un cell/header context | Importar `Subscribe` standalone (allí `table` es la core table) |
| Destructurar `row.getValue` fuera del instance | `row.getValue('id')` siempre |
| `sortingFn` en columnDef | `sortFn` (v9) |
| `left`/`right` en pinning | `start`/`end` (v9) |
| Column defs en mismo archivo del componente | Separar en `columns.tsx` |
| Hex literals en celdas | Token: `text-foreground-muted` |
| `column.getSize()` en cada celda | CSS vars sin `useMemo` (el compiler memoiza) |
| Virtualización sin `contain: 'strict'` | Añadir `style={{ contain: 'strict', overflowAnchor: 'none' }}` |
| `ref` callback sin `data-index` | Siempre `data-index={vRow.index}` |

> Verificado 2026-11-30 — `@tanstack/react-table` **9.3.1** sigue siendo el `latest` de react-table/table-core (2026-10-12) y el pin (`^9.3.1`); la release 9.3.2 (2026-11-14) solo cubre devtools y adapters svelte/solid/angular/ember. `@tanstack/react-virtual` `^3.14.26` → virtual-core 3.19.11. Fuentes primarias y detalle release por release: references/changelog-2026.md.