# TanStack Table — Query & State Integration

Referenciado desde `SKILL.md` § Sorting & Filtering & Pagination y § TanStack Query
Integration. Las reglas (`manual*` siempre, reset de `pageIndex`, filtros fuera de la
tabla) viven en `SKILL.md`.

## Controlled state + API params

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

**Pagination controls:** prev/next buttons with `table.previousPage()` /
`table.nextPage()`, disabled via `table.getCanPreviousPage()` /
`table.getCanNextPage()`.

**Filtering:** Use faceted selects outside the table (not inline inputs). Reset
`pageIndex: 0` when filters change.

## TanStack Query integration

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

Compose: page component owns all state, resets `pageIndex: 0` on sort/filter changes,
calls query hook, renders `<TableSkeleton>` during `isPending`.