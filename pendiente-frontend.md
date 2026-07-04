# Pendiente Frontend — Verificación Skills Frontend vs Código

> Generado: 2026-07-03. Verificación manual de patrones documentados en skills frontend.
> Actualizado: 2026-07-04 — Batch 16 añadido, items 11-15 DONE, items 1/2/3/5/6/16-20 reciclados a NOT_IMPL para iteración continua.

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
| 11 | a11y-01 | accessibility | useFocusTrap for modal/dialog keyboard navigation | DONE |
| 12 | fmga-01 | framer-motion-game-animations | createTransitionVariants for reusable game animations | DONE |
| 13 | seo-01 | seo | createPageMetadata for Next.js 16 generateMetadata | DONE |
| 14 | vcp-01 | vercel-composition-patterns | createContextHook for typed context + hook pairs | DONE |
| 15 | cwv-01 | core-web-vitals | trackWebVital for CWV tracking with threshold ratings | DONE |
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

### a11y-01: useFocusTrap (Accessibility)
- **Skill**: accessibility §Operable — Focus management
- **Pattern**: Hook que atrapa el foco dentro de un contenedor (modal/dialog), cicla Tab/Shift+Tab entre elementos focuseables, y restaura el foco al elemento previo al desmontar.
- **Uso en CryptoDuels**: DepositDialog, WithdrawDialog, GameRulesModal — navegación con teclado sin escapar del diálogo.
- **Estado**: DONE — `useFocusTrap` en `shared/lib/use-focus-trap.ts`.

### fmga-01: createTransitionVariants (Framer Motion)
- **Skill**: framer-motion-game-animations §Orchestration Patterns
- **Pattern**: Factory que crea `Variants` con `transition` configurado (spring/tween) + presets para juegos (coinFlip, diceRoll, higherLower) + overrides para initial/animate/exit.
- **Uso en CryptoDuels**: Animaciones reutilizables de coin flip, dice roll y higher/lower con física consistente.
- **Estado**: DONE — `createTransitionVariants` en `shared/lib/motion-variants.ts`.

### seo-01: createPageMetadata (SEO)
- **Skill**: seo §Next.js 16 metadata API
- **Pattern**: Factory para `generateMetadata` que genera title, description, Open Graph, Twitter card y canonical URL con un solo call. Merge de overrides por campo.
- **Uso en CryptoDuels**: Páginas públicas (landing, games, FAQ) con metadata SEO consistente.
- **Estado**: DONE — `createPageMetadata` en `shared/lib/page-metadata.ts`.

### vcp-01: createContextHook (Composition Patterns)
- **Skill**: vercel-composition-patterns §Gestion de estado — state-context-interface
- **Pattern**: Factory que crea un context tipado + hook con error boundary. El hook lanza si se usa fuera del Provider. Soporta defaultValue.
- **Uso en CryptoDuels**: WalletContext, GameContext, MatchmakingContext — pares context+hook tipados sin boilerplate.
- **Estado**: DONE — `createContextHook` en `shared/lib/create-context-hook.ts`.

### cwv-01: trackWebVital (Core Web Vitals)
- **Skill**: core-web-vitals §Medicion
- **Pattern**: `rateWebVital(name, value)` asigna rating (good/needs-improvement/poor) según thresholds Google 2026 (LCP 2500/4000, INP 200/500, CLS 0.1/0.25). `trackWebVital` invoca callback + log estructurado JSON.
- **Uso en CryptoDuels**: Monitoring de LCP/INP/CLS en producción, envío a analytics.
- **Estado**: DONE — `trackWebVital` + `rateWebVital` en `shared/lib/track-web-vital.ts`.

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

### Batch 16 (2026-07-04) — 5 items (items 11, 12, 13, 14, 15)
- [DONE] a11y-01: useFocusTrap (focus trap hook for modal/dialog keyboard nav, WCAG 2.2)
- [DONE] fmga-01: createTransitionVariants (reusable Framer Motion variants with game presets)
- [DONE] seo-01: createPageMetadata (Next.js 16 generateMetadata factory with OG + Twitter)
- [DONE] vcp-01: createContextHook (typed context + hook pairs with error boundary)
- [DONE] cwv-01: trackWebVital + rateWebVital (CWV tracking with Google 2026 thresholds)

### Pendiente
- Items 1, 2, 3, 5, 6, 16-20: NOT_IMPL (10 items reciclados para iteración continua)
- Items 4, 7, 8, 9, 10, 11, 12, 13, 14, 15: DONE (batches 15-16)
- Próximo batch: implementar 5 de los 10 NOT_IMPL restantes
