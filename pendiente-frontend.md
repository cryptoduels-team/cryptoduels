# Pendiente Frontend — Verificación Skills Frontend vs Código

> Generado: 2026-07-03. Verificación manual de patrones documentados en skills frontend.

## Resumen

| # | ID | Skill | Pattern | Estado |
|---|-----|-------|---------|--------|
| 1 | tq-01 | tanstack-query | useMutationState for shared pending states | NOT_IMPL |
| 2 | tq-02 | tanstack-query | useSuspenseQuery for Suspense-based loading | NOT_IMPL |
| 3 | nbp-01 | next-best-practices | unstable_rethrow in Server Component try/catch | NOT_IMPL |
| 4 | fw3-01 | frontend-web3 | readContractQueryKey for precise Wagmi invalidation | NOT_IMPL |
| 5 | nbp-02 | next-best-practices | after() for non-blocking post-response operations | NOT_IMPL |
| 6 | vrbp-01 | vercel-react-best-practices | cacheSignal for RSC fetch cancellation | DONE |
| 7 | tq-03 | tanstack-query | QueryErrorResetBoundary for error recovery | DONE |
| 8 | vrbp-02 | vercel-react-best-practices | use() API for conditional Promise/Context reads | DONE |
| 9 | tq-04 | tanstack-query | useInfiniteQuery for cursor-based pagination | DONE |
| 10 | tq-05 | tanstack-query | HydrationBoundary + prefetchQuery for server-side prefetch | DONE |

## Detalle

### tq-01: useMutationState (TanStack Query)
- **Skill**: tanstack-query §useMutationState
- **Pattern**: `useMutationState({ filters: { mutationKey, status: "pending" } })` to share pending mutation state across components without props or global state.
- **Uso en CryptoDuels**: Lobby header mostrando "1 depósito procesando" sin levantar estado global.
- **Estado**: NOT_IMPL — no se usa `useMutationState` en ningún archivo.

### tq-02: useSuspenseQuery (TanStack Query)
- **Skill**: tanstack-query §useSuspenseQuery
- **Pattern**: `useSuspenseQuery` con `queryOptions()` compartido para datos que siempre están disponibles (duel detail). Suspense boundary maneja loading, ErrorBoundary maneja errores.
- **Uso en CryptoDuels**: Duel detail page — sin isPending/isError manual.
- **Estado**: NOT_IMPL — no se usa `useSuspenseQuery` en ningún archivo.

### nbp-01: unstable_rethrow (Next.js)
- **Skill**: next-best-practices §Error Handling
- **Pattern**: `unstable_rethrow(error)` en catch blocks de Server Components para no capturar `notFound()`, `redirect()`, `unauthorized()`.
- **Uso en CryptoDuels**: Server Components que hacen fetch con try/catch.
- **Estado**: NOT_IMPL — no se usa `unstable_rethrow` en ningún archivo.

### fw3-01: readContractQueryKey (Wagmi)
- **Skill**: frontend-web3 + tanstack-query §Wagmi v2 Coordination
- **Pattern**: `readContractQueryKey({ address, abi, functionName, args })` para invalidar queries de Wagmi precisamente desde lógica propia.
- **Uso en CryptoDuels**: Tras deposit/withdraw, invalidar query de balance on-chain.
- **Estado**: NOT_IMPL — no se usa `readContractQueryKey` en ningún archivo.

### nbp-02: after() (Next.js)
- **Skill**: next-best-practices + vercel-react-best-practices §server-after-nonblocking
- **Pattern**: `after(async () => { ... })` para operaciones no bloqueantes (logging, analytics) después de enviar la response.
- **Uso en CryptoDuels**: Audit logging de operaciones de fondos sin bloquear la response.
- **Estado**: NOT_IMPL — no se usa `after()` en ningún archivo.

### vrbp-01: cacheSignal (React 19.2)
- **Skill**: vercel-react-best-practices §cacheSignal
- **Pattern**: `cacheSignal()` dentro de `cache()` para cancelar fetches cuando el RSC se desmonta.
- **Uso en CryptoDuels**: Server Components con fetches costosos que pueden cancelarse.
- **Estado**: DONE — `createCancellableCache` en `shared/lib/cache-signal.ts`.

### tq-03: QueryErrorResetBoundary (TanStack Query)
- **Skill**: tanstack-query §Error Handling
- **Pattern**: `QueryErrorResetBoundary` + `unstable_catchError` para recovery con retry que limpia estado de error de TanStack Query.
- **Uso en CryptoDuels**: Boundary de error para queries que puede retry + reset query state.
- **Estado**: DONE — `QueryBoundary` en `shared/lib/query-error-boundary.tsx`.

### vrbp-02: use() API (React 19)
- **Skill**: vercel-react-best-practices §use() API
- **Pattern**: `use(promise)` o `use(context)` para leer Promises/Context condicionalmente dentro de condicionales/loops.
- **Uso en CryptoDuels**: Client Components que reciben Promises del Server Component.
- **Estado**: DONE — `usePromise` en `shared/lib/use-promise.ts`.

### tq-04: useInfiniteQuery (TanStack Query)
- **Skill**: tanstack-query §Pagination — references/advanced-patterns.md
- **Pattern**: `useInfiniteQuery` con cursor-based pagination (`initialPageParam: undefined`, `getNextPageParam` retorna `undefined` para fin).
- **Uso en CryptoDuels**: Historial de duelos con paginación cursor-based.
- **Estado**: DONE — `useDuelHistory` en `duels/hooks/use-duel-history.ts`.

### tq-05: HydrationBoundary + prefetchQuery (TanStack Query)
- **Skill**: tanstack-query §Server-Side Prefetching — references/advanced-patterns.md
- **Pattern**: Server Component llama `void queryClient.prefetchQuery(queryOptions)` (no await = streaming), envuelve en `<HydrationBoundary state={dehydrate(queryClient)}>`, client usa mismo `queryOptions()` factory.
- **Uso en CryptoDuels**: Dashboard page — sin loading flash, datos pre-hidratados del servidor.
- **Estado**: DONE — `createHydrationState` en `shared/lib/prefetch-query.ts`.

---

## Implementación por batch

### Batch 9 (2026-07-03) — 5 items
- [DONE] tq-01: usePendingMutations hook
- [DONE] tq-02: createSuspenseQueryOptions helper
- [DONE] nbp-01: withServerRethrow wrapper
- [DONE] fw3-01: invalidateContractRead utility
- [DONE] nbp-02: scheduleAfterResponse utility

### Batch 10 (2026-07-03) — 5 items
- [DONE] vrbp-01: createCancellableCache utility
- [DONE] tq-03: QueryBoundary component (QueryErrorResetBoundary + unstable_catchError)
- [DONE] vrbp-02: usePromise helper
- [DONE] tq-04: useDuelHistory hook (useInfiniteQuery)
- [DONE] tq-05: createHydrationState utility (prefetchQuery + dehydrate)

### Pendiente
- (none — all items processed)
