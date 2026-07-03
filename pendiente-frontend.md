# Pendiente Frontend — Verificación Skills Frontend vs Código

> Generado: 2026-07-03. Verificación manual de patrones documentados en skills frontend.
> Actualizado: 2026-07-03 — Batch 12 añadido, items 6-10 reciclados a NOT_IMPL para iteración continua.

## Resumen

| # | ID | Skill | Pattern | Estado |
|---|-----|-------|---------|--------|
| 1 | tq-01 | tanstack-query | useMutationState for shared pending states | NOT_IMPL |
| 2 | tq-02 | tanstack-query | useSuspenseQuery for Suspense-based loading | NOT_IMPL |
| 3 | nbp-01 | next-best-practices | unstable_rethrow in Server Component try/catch | NOT_IMPL |
| 4 | fw3-01 | frontend-web3 | readContractQueryKey for precise Wagmi invalidation | NOT_IMPL |
| 5 | nbp-02 | next-best-practices | after() for non-blocking post-response operations | NOT_IMPL |
| 6 | vrbp-01 | vercel-react-best-practices | cacheSignal for RSC fetch cancellation | NOT_IMPL |
| 7 | tq-03 | tanstack-query | QueryErrorResetBoundary for error recovery | NOT_IMPL |
| 8 | vrbp-02 | vercel-react-best-practices | use() API for conditional Promise/Context reads | NOT_IMPL |
| 9 | tq-04 | tanstack-query | useInfiniteQuery for cursor-based pagination | NOT_IMPL |
| 10 | tq-05 | tanstack-query | HydrationBoundary + prefetchQuery for server-side prefetch | NOT_IMPL |
| 11 | a11y-01 | accessibility | useFocusTrap for modal/dialog keyboard navigation | DONE |
| 12 | fmga-01 | framer-motion-game-animations | createTransitionVariants for reusable game animations | DONE |
| 13 | seo-01 | seo | createPageMetadata for Next.js 16 generateMetadata | DONE |
| 14 | vcp-01 | vercel-composition-patterns | createContextHook for typed context + hook pairs | DONE |
| 15 | cwv-01 | core-web-vitals | trackWebVital for CWV tracking with threshold ratings | DONE |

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
- **Estado**: NOT_IMPL — reciclado de DONE a NOT_IMPL para iteración (batch 10 lo implementó en feature branch, pendiente de merge a main).

### tq-03: QueryErrorResetBoundary (TanStack Query)
- **Skill**: tanstack-query §Error Handling
- **Pattern**: `QueryErrorResetBoundary` + `unstable_catchError` para recovery con retry que limpia estado de error de TanStack Query.
- **Uso en CryptoDuels**: Boundary de error para queries que puede retry + reset query state.
- **Estado**: NOT_IMPL — reciclado de DONE a NOT_IMPL para iteración (batch 10 lo implementó en feature branch, pendiente de merge a main).

### vrbp-02: use() API (React 19)
- **Skill**: vercel-react-best-practices §use() API
- **Pattern**: `use(promise)` o `use(context)` para leer Promises/Context condicionalmente dentro de condicionales/loops.
- **Uso en CryptoDuels**: Client Components que reciben Promises del Server Component.
- **Estado**: NOT_IMPL — reciclado de DONE a NOT_IMPL para iteración (batch 10 lo implementó en feature branch, pendiente de merge a main).

### tq-04: useInfiniteQuery (TanStack Query)
- **Skill**: tanstack-query §Pagination — references/advanced-patterns.md
- **Pattern**: `useInfiniteQuery` con cursor-based pagination (`initialPageParam: undefined`, `getNextPageParam` retorna `undefined` para fin).
- **Uso en CryptoDuels**: Historial de duelos con paginación cursor-based.
- **Estado**: NOT_IMPL — reciclado de DONE a NOT_IMPL para iteración (batch 10 lo implementó en feature branch, pendiente de merge a main).

### tq-05: HydrationBoundary + prefetchQuery (TanStack Query)
- **Skill**: tanstack-query §Server-Side Prefetching — references/advanced-patterns.md
- **Pattern**: Server Component llama `void queryClient.prefetchQuery(queryOptions)` (no await = streaming), envuelve en `<HydrationBoundary state={dehydrate(queryClient)}>`, client usa mismo `queryOptions()` factory.
- **Uso en CryptoDuels**: Dashboard page — sin loading flash, datos pre-hidratados del servidor.
- **Estado**: NOT_IMPL — reciclado de DONE a NOT_IMPL para iteración (batch 10 lo implementó en feature branch, pendiente de merge a main).

### a11y-01: useFocusTrap (Accessibility / WCAG 2.2)
- **Skill**: accessibility §Keyboard Navigation
- **Pattern**: `useFocusTrap()` hook que atrapa Tab/Shift+Tab dentro de un container, ciclando focus entre primer y último elemento focusable. Restaura focus al elemento previo al desmontar.
- **Uso en CryptoDuels**: Modales de wallet connection, diálogo de resultado de duelo, formularios de deposit/withdraw.
- **Estado**: DONE — `useFocusTrap` en `shared/lib/use-focus-trap.ts`.

### fmga-01: createTransitionVariants (Framer Motion)
- **Skill**: framer-motion-game-animations §Variants
- **Pattern**: `createTransitionVariants(config, overrides)` factory que produce Variants de Framer Motion con presets de juego (coinFlip, diceRoll, higherLower) y spring/tween transitions tipadas.
- **Uso en CryptoDuels**: Estandarizar animaciones de juegos (coin flip 3D rotation, dice roll spring, higher-lower tween).
- **Estado**: DONE — `createTransitionVariants` en `shared/lib/motion-variants.ts`.

### seo-01: createPageMetadata (Next.js 16 SEO)
- **Skill**: seo §Metadata API
- **Pattern**: `createPageMetadata({ title, description, path, overrides })` factory que produce `Metadata` de Next.js 16 con Open Graph, Twitter cards, canonical URL, y merge de overrides.
- **Uso en CryptoDuels**: Estandarizar SEO metadata en lobby, duels, history, leaderboard pages.
- **Estado**: DONE — `createPageMetadata` en `shared/lib/page-metadata.ts`.

### vcp-01: createContextHook (React Composition)
- **Skill**: vercel-composition-patterns §Context Providers
- **Pattern**: `createContextHook<T>(name, defaultValue?)` factory que crea un par Provider + useContext hook con error boundary automático para missing provider.
- **Uso en CryptoDuels**: Eliminar boilerplate de createContext + useContext + null check en compound components (DuelCard, WalletProvider, GameProvider).
- **Estado**: DONE — `createContextHook` en `shared/lib/create-context-hook.ts`.

### cwv-01: trackWebVital (Core Web Vitals)
- **Skill**: core-web-vitals §Tracking
- **Pattern**: `rateWebVital(name, value)` retorna rating ('good' | 'needs-improvement' | 'poor') según thresholds de Google 2026. `trackWebVital(metric, callback?)` ratea, callback opcional, y log estructurado JSON.
- **Uso en CryptoDuels**: Tracking de LCP/INP/CLS con thresholds, reportar a Sentry/analytics cuando no son 'good'.
- **Estado**: DONE — `trackWebVital` + `rateWebVital` en `shared/lib/track-web-vital.ts`.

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

### Batch 12 (2026-07-03) — 5 items (NUEVOS patrones de skills no cubiertas)
- [DONE] a11y-01: useFocusTrap hook (focus trap for modals, WCAG 2.2)
- [DONE] fmga-01: createTransitionVariants factory (Framer Motion game animation presets)
- [DONE] seo-01: createPageMetadata factory (Next.js 16 SEO metadata)
- [DONE] vcp-01: createContextHook factory (typed context + hook pairs)
- [DONE] cwv-01: trackWebVital utility (Core Web Vitals tracking with thresholds)

### Pendiente
- Items 1-10: NOT_IMPL (reciclados de batches 9-10 para iteración continua)
- Items 11-15: DONE (batch 12)
- Próximo batch: implementar 5 de los 10 NOT_IMPL restantes
