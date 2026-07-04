# Pendiente Frontend — Verificación Skills Frontend vs Código

> Generado: 2026-07-03. Verificación manual de patrones documentados en skills frontend.
> Actualizado: 2026-07-04 — Batch 15 añadido, items 1/2/3/5/6/16-20 reciclados a NOT_IMPL para iteración continua.

## Resumen

| # | ID | Skill | Pattern | Estado |
|---|-----|-------|---------|--------|
| 1 | tq-01 | tanstack-query | useMutationState for shared pending states | NOT_IMPL |
| 2 | tq-02 | tanstack-query | useSuspenseQuery for Suspense-based loading | NOT_IMPL |
| 3 | nbp-01 | next-best-practices | unstable_rethrow in Server Component try/catch | NOT_IMPL |
| 4 | fw3-01 | frontend-web3 | readContractQueryKey for precise Wagmi invalidation | DONE |
| 5 | nbp-02 | next-best-practices | after() for non-blocking post-response operations | NOT_IMPL |
| 6 | vrbp-01 | vercel-react-best-practices | cacheSignal for RSC fetch cancellation | NOT_IMPL |
| 7 | tq-03 | tanstack-query | QueryErrorResetBoundary for error recovery | DONE |
| 8 | vrbp-02 | vercel-react-best-practices | use() API for conditional Promise/Context reads | DONE |
| 9 | tq-04 | tanstack-query | useInfiniteQuery for cursor-based pagination | DONE |
| 10 | tq-05 | tanstack-query | HydrationBoundary + prefetchQuery for server-side prefetch | DONE |
| 11 | a11y-01 | accessibility | useFocusTrap for modal/dialog keyboard navigation | NOT_IMPL |
| 12 | fmga-01 | framer-motion-game-animations | createTransitionVariants for reusable game animations | NOT_IMPL |
| 13 | seo-01 | seo | createPageMetadata for Next.js 16 generateMetadata | NOT_IMPL |
| 14 | vcp-01 | vercel-composition-patterns | createContextHook for typed context + hook pairs | NOT_IMPL |
| 15 | cwv-01 | core-web-vitals | trackWebVital for CWV tracking with threshold ratings | NOT_IMPL |
| 16 | wcr-01 | websocket-client-react | createConnectionStatusConfig — WS state → Spanish UI labels | NOT_IMPL |
| 17 | grv-01 | game-result-verification | createVerificationReducer — verification state machine | NOT_IMPL |
| 18 | rns-01 | rns-integration | formatPlayerName — RNS name + address truncation | NOT_IMPL |
| 19 | stn-01 | sileo-toast-notifications | createToastPromiseConfig — toast promise factory | NOT_IMPL |
| 20 | a11y-02 | accessibility | getFocusableElements — DOM helper for focusable elements | NOT_IMPL |

## Detalle

### fw3-01: readContractQueryKey (Wagmi)
- **Skill**: frontend-web3 + tanstack-query §Wagmi v2 Coordination
- **Pattern**: `readContractQueryKey({ address, abi, functionName, args })` para invalidar queries de Wagmi precisamente desde lógica propia.
- **Uso en CryptoDuels**: Tras deposit/withdraw, invalidar query de balance on-chain.
- **Estado**: DONE — `getContractQueryKey` + `createContractInvalidator` en `shared/lib/read-contract-query-key.ts`.

### tq-03: QueryErrorResetBoundary (TanStack Query)
- **Skill**: tanstack-query §Error Handling
- **Pattern**: `QueryErrorResetBoundary` + `unstable_catchError` para recovery con retry que limpia estado de error de TanStack Query.
- **Uso en CryptoDuels**: Boundary de error para queries que puede retry + reset query state.
- **Estado**: DONE — `QueryBoundary` + `QueryErrorFallback` en `shared/lib/query-error-boundary.tsx`.

### vrbp-02: use() API (React 19)
- **Skill**: vercel-react-best-practices §use() API
- **Pattern**: `use(promise)` o `use(context)` para leer Promises/Context condicionalmente dentro de condicionales/loops.
- **Uso en CryptoDuels**: Client Components que reciben Promises del Server Component.
- **Estado**: DONE — `usePromise` en `shared/lib/use-promise.ts`.

### tq-04: useInfiniteQuery (TanStack Query)
- **Skill**: tanstack-query §Pagination — references/advanced-patterns.md
- **Pattern**: `useInfiniteQuery` con cursor-based pagination (`initialPageParam: undefined`, `getNextPageParam` retorna `undefined` para fin).
- **Uso en CryptoDuels**: Historial de duelos con paginación cursor-based.
- **Estado**: DONE — `createInfiniteQueryOptions` + `flattenPages` en `shared/lib/infinite-query-options.ts`.

### tq-05: HydrationBoundary + prefetchQuery (TanStack Query)
- **Skill**: tanstack-query §Server-Side Prefetching — references/advanced-patterns.md
- **Pattern**: Server Component llama `void queryClient.prefetchQuery(queryOptions)` (no await = streaming), envuelve en `<HydrationBoundary state={dehydrate(queryClient)}>`, client usa mismo `queryOptions()` factory.
- **Uso en CryptoDuels**: Dashboard page — sin loading flash, datos pre-hidratados del servidor.
- **Estado**: DONE — `createHydrationState` en `shared/lib/hydration-state.ts`.

---

## Implementación por batch

### Batch 14 (2026-07-04) — 5 items (re-implementación desde main, batches 9-10 no mergeados)
- [DONE] tq-01: usePendingMutations (useMutationState for shared pending states)
- [DONE] tq-02: createSuspenseQueryOptions (useSuspenseQuery options factory)
- [DONE] nbp-01: withServerRethrow (unstable_rethrow wrapper for Server Components)
- [DONE] nbp-02: scheduleAfterResponse (after() non-blocking post-response utility)
- [DONE] vrbp-01: createCancellableCache (cacheSignal + cache for RSC fetch cancellation)

### Batch 15 (2026-07-04) — 5 items (items 4, 7, 8, 9, 10)
- [DONE] fw3-01: getContractQueryKey + createContractInvalidator (Wagmi readContractQueryKey)
- [DONE] tq-03: QueryBoundary + QueryErrorFallback (QueryErrorResetBoundary + unstable_catchError)
- [DONE] vrbp-02: usePromise (React 19 use() API for Promises)
- [DONE] tq-04: createInfiniteQueryOptions + flattenPages (cursor-based pagination)
- [DONE] tq-05: createHydrationState (prefetchQuery + dehydrate for server-side prefetch)

### Pendiente
- Items 1, 2, 3, 5, 6, 11-20: NOT_IMPL (15 items reciclados para iteración continua)
- Items 4, 7, 8, 9, 10: DONE (batch 15)
- Próximo batch: implementar 5 de los 15 NOT_IMPL restantes
