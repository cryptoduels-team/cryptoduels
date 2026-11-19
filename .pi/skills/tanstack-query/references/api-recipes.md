# TanStack Query — API Recipes (CryptoDuels)

Ejemplos completos de las APIs de v5 que en SKILL.md solo se resumen para conservar el procedimiento de decisión. Copiados íntegros de SKILL.md (mismo `[verified]`).

Load when: implementing Suspense queries, `useQueries` con `combine`, `useMutationState`, paginación por cursor, o el boundary de error de una pantalla.

---

## Suspense + React 19

```ts
export function useDuelSuspense(duelId: string) {
  const { data } = useSuspenseQuery({
    queryKey: queryKeys.duels.detail(duelId),
    queryFn: () => fetchDuelStatus(duelId),
    staleTime: 5_000,
  });
  return data; // siempre definido
}
```

**Reglas**:
- `useSuspenseQuery` requiere `<Suspense>` boundary arriba
- NO acepta `enabled: false` — usar `useQuery` cuando dato puede no estar disponible
- Pareja: `useSuspenseInfiniteQuery` y `useSuspenseQueries`

## useQueries — combine (v5.100+)

`useQueries` con `combine` para derivar valores compuestos sin render extra:

```ts
export function useDuelDashboard(playerAddress: string, opponentAddress: string) {
  const queries = useQueries({
    queries: [
      { queryKey: queryKeys.duels.active(playerAddress), queryFn: () => fetchDuelActive(playerAddress) },
      { queryKey: queryKeys.duels.active(opponentAddress), queryFn: () => fetchDuelActive(opponentAddress) },
    ],
    combine: (results) => ({
      playerData: results[0],
      opponentData: results[1],
      matched: results.some((r) => r.data !== undefined),
      loading: results.some((r) => r.isLoading),
    }),
  });
  return queries;
}
```

> `combine` recibe array de `UseQueryResult[]` y devuelve valor derivado. Útil para dashboard queries que agrupan datos de múltiples players.

## useMutationState

```ts
export function usePendingDeposits(address: string) {
  const variables = useMutationState({
    filters: { mutationKey: ["deposit", address], status: "pending" },
    select: (mutation) => mutation.state.variables as string,
  });
  return variables;
}
```


---

## Pagination

### Infinite query — maxPages (v5.101+)

Límite de páginas para evitar infinite scroll infinito.

```ts
export function useDuelHistory(address: string) {
  return useInfiniteQuery({
    queryKey: ["duels", "history", address] as const,
    queryFn: ({ pageParam }) => fetchDuelHistory({ address, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    maxPages: 3, // <-- mantiene en cache solo las últimas N páginas
  });
}
```

Flatten: `data.pages.flatMap(p => p.items)`. `maxPages` descarta páginas antiguas de cache automáticamente.

### Infinite query — useSuspenseInfiniteQuery

```ts
export function useDuelHistorySuspense(address: string) {
  const { data } = useSuspenseInfiniteQuery({
    queryKey: ["duels", "history", address] as const,
    queryFn: ({ pageParam }) => fetchDuelHistory({ address, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    maxPages: 3,
  });
  return data; // siempre definido
}
```

## Error Handling

```tsx
<QueryErrorResetBoundary>
  {({ reset }) => (
    <div role="alert">
      <p>Error cargando datos</p>
      <button onClick={() => { reset(); retry(); }}>Reintentar</button>
    </div>
  )}
</QueryErrorResetBoundary>
```

Retry config tipado: el segundo argumento es `unknown`, hay que estrechar antes de leer `.status`.

```ts
retry: (failureCount, error) =>
  error instanceof HttpError && error.status < 500 ? false : failureCount < 2,
```

