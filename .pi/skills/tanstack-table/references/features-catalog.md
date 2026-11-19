# TanStack Table v9 — Feature Catalog & v8 Migration Map

Cargado desde `SKILL.md` § Features Pattern. Catálogo completo de features, mapeo
v8 → v9 y deprecaciones. La regla de decisión vive en `SKILL.md`.

## Feature Registry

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

## v8 → v9 Row Model Mapping

| v8 Option | v9 `tableFeatures` Slot | v9 Factory |
|-----------|------------------------|------------|
| `getCoreRowModel()` | automatic | not needed |
| `getFilteredRowModel()` | `filteredRowModel` | `createFilteredRowModel()` |
| `getSortedRowModel()` | `sortedRowModel` | `createSortedRowModel()` |
| `getPaginationRowModel()` | `paginatedRowModel` | `createPaginatedRowModel()` |
| `getExpandedRowModel()` | `expandedRowModel` | `createExpandedRowModel()` |
| `getGroupedRowModel()` | `groupedRowModel` | `createGroupedRowModel()` |
| `getFacetedRowModel()` | `facetedRowModel` | `createFacetedRowModel()` |

`stockFeatures` bundles all of the above (v8-like behavior, larger bundle) but **not**
the core row model — see `SKILL.md` § CryptoDuels Tables.

## Deprecated in v9

| Deprecated | Use instead |
|---|---|
| `filterFns` registry | individual `filterFn_*` imports (e.g. `filterFn_includesString`) |
| `sortFns` registry | individual `sortFn_*` imports |
| `aggregationFns` registry | individual `aggregationFn_*` imports |
| `useLegacyTable` + `@tanstack/react-table/legacy` | `useTable` — temporary v8-compat shim, bundles every feature |
| `column.getAggregationFn()` | `column.getAggregationFns()` |

The registries still work, but spreading one puts every built-in function in the
bundle. Register only what you use on `tableFeatures({ ... })`, or pass the function
directly in the column def with no registration at all. String names (including the
default `'auto'`) only resolve functions you registered.
([migrating guide](https://tanstack.com/table/latest/docs/framework/react/guide/migrating))

## Full `tableFeatures()` Declaration

```tsx
import {
  tableFeatures, rowSortingFeature, rowPaginationFeature,
  createSortedRowModel, createPaginatedRowModel,
  sortFn_alphanumeric, sortFn_text,
} from '@tanstack/react-table'

const features = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, text: sortFn_text }, // register only what columns reference
})
```

Register individual `*Fn_*` functions, not the wholesale registries — see
[Deprecated in v9](#deprecated-in-v9).