# Pendiente Frontend — Verificación Skills Frontend vs Código

> Generado: 2026-07-03. Verificación manual de patrones documentados en skills frontend.
> Actualizado: 2026-07-04 — Batch 14 añadido, items 4/7/9 reciclados a NOT_IMPL para iteración continua.

## Resumen

| # | ID | Skill | Pattern | Estado |
|---|-----|-------|---------|--------|
| 1 | tq-01 | tanstack-query | useMutationState for shared pending states | DONE |
| 2 | tq-02 | tanstack-query | useSuspenseQuery for Suspense-based loading | DONE |
| 3 | nbp-01 | next-best-practices | unstable_rethrow in Server Component try/catch | DONE |
| 4 | fw3-01 | frontend-web3 | readContractQueryKey for precise Wagmi invalidation | NOT_IMPL |
| 5 | nbp-02 | next-best-practices | after() for non-blocking post-response operations | DONE |
| 6 | vrbp-01 | vercel-react-best-practices | cacheSignal for RSC fetch cancellation | DONE |
| 7 | tq-03 | tanstack-query | QueryErrorResetBoundary for error recovery | NOT_IMPL |
| 8 | vrbp-02 | vercel-react-best-practices | use() API for conditional Promise/Context reads | NOT_IMPL |
| 9 | tq-04 | tanstack-query | useInfiniteQuery for cursor-based pagination | NOT_IMPL |
| 10 | tq-05 | tanstack-query | HydrationBoundary + prefetchQuery for server-side prefetch | NOT_IMPL |
| 11 | a11y-01 | accessibility | useFocusTrap for modal/dialog keyboard navigation | NOT_IMPL |
| 12 | fmga-01 | framer-motion-game-animations | createTransitionVariants for reusable game animations | NOT_IMPL |
| 13 | seo-01 | seo | createPageMetadata for Next.js 16 generateMetadata | NOT_IMPL |
| 14 | vcp-01 | vercel-composition-patterns | createContextHook for typed context + hook pairs | NOT_IMPL |
| 15 | cwv-01 | core-web-vitals | trackWebVital for CWV tracking with threshold ratings | NOT_IMPL |
| 16 | wcr-01 | websocket-client-react | createConnectionStatusConfig — WS state → Spanish UI labels | DONE |
| 17 | grv-01 | game-result-verification | createVerificationReducer — verification state machine | DONE |
| 18 | rns-01 | rns-integration | formatPlayerName — RNS name + address truncation | DONE |
| 19 | stn-01 | sileo-toast-notifications | createToastPromiseConfig — toast promise factory | DONE |
| 20 | a11y-02 | accessibility | getFocusableElements — DOM helper for focusable elements | DONE |

## Detalle

### tq-01: useMutationState (TanStack Query)
- **Skill**: tanstack-query §useMutationState
- **Pattern**: `useMutationState({ filters: { mutationKey, status: "pending" } })` to share pending mutation state across components without props or global state.
- **Uso en CryptoDuels**: Lobby header mostrando "1 depósito procesando" sin levantar estado global.
- **Estado**: DONE — `usePendingMutations` en `shared/lib/use-pending-mutations.ts`.

### tq-02: useSuspenseQuery (TanStack Query)
- **Skill**: tanstack-query §useSuspenseQuery
- **Pattern**: `useSuspenseQuery` con `queryOptions()` compartido para datos que siempre están disponibles (duel detail). Suspense boundary maneja loading, ErrorBoundary maneja errores.
- **Uso en CryptoDuels**: Duel detail page — sin isPending/isError manual.
- **Estado**: DONE — `createSuspenseQueryOptions` en `shared/lib/suspense-query-options.ts`.

### nbp-01: unstable_rethrow (Next.js)
- **Skill**: next-best-practices §Error Handling
- **Pattern**: `unstable_rethrow(error)` en catch blocks de Server Components para no capturar `notFound()`, `redirect()`, `unauthorized()`.
- **Uso en CryptoDuels**: Server Components que hacen fetch con try/catch.
- **Estado**: DONE — `withServerRethrow` en `shared/lib/server-rethrow.ts`.

### fw3-01: readContractQueryKey (Wagmi)
- **Skill**: frontend-web3 + tanstack-query §Wagmi v2 Coordination
- **Pattern**: `readContractQueryKey({ address, abi, functionName, args })` para invalidar queries de Wagmi precisamente desde lógica propia.
- **Uso en CryptoDuels**: Tras deposit/withdraw, invalidar query de balance on-chain.
- **Estado**: NOT_IMPL — reciclado de DONE a NOT_IMPL para iteración continua.

### nbp-02: after() (Next.js)
- **Skill**: next-best-practices + vercel-react-best-practices §server-after-nonblocking
- **Pattern**: `after(async () => { ... })` para operaciones no bloqueantes (logging, analytics) después de enviar la response.
- **Uso en CryptoDuels**: Audit logging de operaciones de fondos sin bloquear la response.
- **Estado**: DONE — `scheduleAfterResponse` en `shared/lib/after-response.ts`.

### vrbp-01: cacheSignal (React 19.2)
- **Skill**: vercel-react-best-practices §cacheSignal
- **Pattern**: `cacheSignal()` dentro de `cache()` para cancelar fetches cuando el RSC se desmonta.
- **Uso en CryptoDuels**: Server Components con fetches costosos que pueden cancelarse.
- **Estado**: DONE — `createCancellableCache` en `shared/lib/cache-signal.ts`.

### tq-03: QueryErrorResetBoundary (TanStack Query)
- **Skill**: tanstack-query §Error Handling
- **Pattern**: `QueryErrorResetBoundary` + `unstable_catchError` para recovery con retry que limpia estado de error de TanStack Query.
- **Uso en CryptoDuels**: Boundary de error para queries que puede retry + reset query state.
- **Estado**: NOT_IMPL — reciclado de DONE a NOT_IMPL para iteración continua.

### vrbp-02: use() API (React 19)
- **Skill**: vercel-react-best-practices §use() API
- **Pattern**: `use(promise)` o `use(context)` para leer Promises/Context condicionalmente dentro de condicionales/loops.
- **Uso en CryptoDuels**: Client Components que reciben Promises del Server Component.
- **Estado**: NOT_IMPL — reciclado de DONE a NOT_IMPL para iteración continua.

### tq-04: useInfiniteQuery (TanStack Query)
- **Skill**: tanstack-query §Pagination — references/advanced-patterns.md
- **Pattern**: `useInfiniteQuery` con cursor-based pagination (`initialPageParam: undefined`, `getNextPageParam` retorna `undefined` para fin).
- **Uso en CryptoDuels**: Historial de duelos con paginación cursor-based.
- **Estado**: NOT_IMPL — reciclado de DONE a NOT_IMPL para iteración continua.

### tq-05: HydrationBoundary + prefetchQuery (TanStack Query)
- **Skill**: tanstack-query §Server-Side Prefetching — references/advanced-patterns.md
- **Pattern**: Server Component llama `void queryClient.prefetchQuery(queryOptions)` (no await = streaming), envuelve en `<HydrationBoundary state={dehydrate(queryClient)}>`, client usa mismo `queryOptions()` factory.
- **Uso en CryptoDuels**: Dashboard page — sin loading flash, datos pre-hidratados del servidor.
- **Estado**: NOT_IMPL — reciclado de DONE a NOT_IMPL para iteración continua.

### a11y-01: useFocusTrap (Accessibility / WCAG 2.2)
- **Skill**: accessibility §Keyboard Navigation
- **Pattern**: `useFocusTrap()` hook que atrapa Tab/Shift+Tab dentro de un container, ciclando focus entre primer y último elemento focusable. Restaura focus al elemento previo al desmontar.
- **Uso en CryptoDuels**: Modales de wallet connection, diálogo de resultado de duelo, formularios de deposit/withdraw.
- **Estado**: NOT_IMPL — reciclado de DONE a NOT_IMPL para iteración continua.

### fmga-01: createTransitionVariants (Framer Motion)
- **Skill**: framer-motion-game-animations §Variants
- **Pattern**: `createTransitionVariants(config, overrides)` factory que produce Variants de Framer Motion con presets de juego (coinFlip, diceRoll, higherLower) y spring/tween transitions tipadas.
- **Uso en CryptoDuels**: Estandarizar animaciones de juegos (coin flip 3D rotation, dice roll spring, higher-lower tween).
- **Estado**: NOT_IMPL — reciclado de DONE a NOT_IMPL para iteración continua.

### seo-01: createPageMetadata (Next.js 16 SEO)
- **Skill**: seo §Metadata API
- **Pattern**: `createPageMetadata({ title, description, path, overrides })` factory que produce `Metadata` de Next.js 16 con Open Graph, Twitter cards, canonical URL, y merge de overrides.
- **Uso en CryptoDuels**: Estandarizar SEO metadata en lobby, duels, history, leaderboard pages.
- **Estado**: NOT_IMPL — reciclado de DONE a NOT_IMPL para iteración continua.

### vcp-01: createContextHook (React Composition)
- **Skill**: vercel-composition-patterns §Context Providers
- **Pattern**: `createContextHook<T>(name, defaultValue?)` factory que crea un par Provider + useContext hook con error boundary automático para missing provider.
- **Uso en CryptoDuels**: Eliminar boilerplate de createContext + useContext + null check en compound components (DuelCard, WalletProvider, GameProvider).
- **Estado**: NOT_IMPL — reciclado de DONE a NOT_IMPL para iteración continua.

### cwv-01: trackWebVital (Core Web Vitals)
- **Skill**: core-web-vitals §Tracking
- **Pattern**: `rateWebVital(name, value)` retorna rating ('good' | 'needs-improvement' | 'poor') según thresholds de Google 2026. `trackWebVital(metric, callback?)` ratea, callback opcional, y log estructurado JSON.
- **Uso en CryptoDuels**: Tracking de LCP/INP/CLS con thresholds, reportar a analytics cuando no son 'good'.
- **Estado**: NOT_IMPL — reciclado de DONE a NOT_IMPL para iteración continua.

### wcr-01: createConnectionStatusConfig (WebSocket Client React)
- **Skill**: websocket-client-react §Connection Status UI
- **Pattern**: `createConnectionStatusConfig(overrides?)` factory que produce `Record<ConnectionState, { label, color, pulse }>` con labels en español (RAE), colores Tailwind, y pulse boolean para animación.
- **Uso en CryptoDuels**: Lobby header mostrando estado de conexión WebSocket ("Conectando...", "Conectado", "Desconectado") con `role="status"` + `aria-live="polite"`.
- **Estado**: DONE — `createConnectionStatusConfig` en `shared/lib/connection-status-config.ts`.

### grv-01: createVerificationReducer (Game Result Verification)
- **Skill**: game-result-verification §Verification State Machine
- **Pattern**: `createVerificationReducer()` produce un reducer tipado para el state machine `pending → optimistic → verified → finalized` con estados terminales `mismatch` y `timeout`. Transiciones inválidas se ignoran (no throw).
- **Uso en CryptoDuels**: Hook `useDuelResultVerification` para manejar transiciones de verificación on-chain de resultados de duelo.
- **Estado**: DONE — `createVerificationReducer` en `shared/lib/verification-reducer.ts`.

### rns-01: formatPlayerName (RNS Integration)
- **Skill**: rns-integration §Truncation Helper + §Display Pattern
- **Pattern**: `formatPlayerName({ rnsName, address })` retorna `.ron` name si existe, si no trunca el address a formato `0xbd4b...5c0d`. `truncateAddress(address)` helper exportado por separado.
- **Uso en CryptoDuels**: Lobby player list, duel screen header, duel card — mostrar "alice.ron" o "0xbd4b...5c0d" según disponibilidad.
- **Estado**: DONE — `formatPlayerName` + `truncateAddress` en `shared/lib/format-player-name.ts`.

### stn-01: createToastPromiseConfig (Sileo Toast Notifications)
- **Skill**: sileo-toast-notifications §Promise-Based Toasts
- **Pattern**: `createToastPromiseConfig(operation, overrides?)` factory que produce config `{ loading, success, error }` para `sileo.promise()` con labels en español por tipo de operación (deposit, withdraw, approve, duel-entry).
- **Uso en CryptoDuels**: Flujos de deposit/withdraw/approve/duel-entry con toast loading → success/error automático.
- **Estado**: DONE — `createToastPromiseConfig` en `shared/lib/toast-promise-config.ts`.

### a11y-02: getFocusableElements (Accessibility / WCAG 2.2)
- **Skill**: accessibility §Keyboard Navigation
- **Pattern**: `getFocusableElements(container)` retorna `HTMLElement[]` de elementos focusable dentro de un container. `FOCUSABLE_SELECTOR` exportado como constante. Excluye disabled y tabindex="-1".
- **Uso en CryptoDuels**: Complementa `useFocusTrap` — usado por modales, dialogs, y cualquier componente que necesite navegación por teclado.
- **Estado**: DONE — `getFocusableElements` + `FOCUSABLE_SELECTOR` en `shared/lib/get-focusable-elements.ts`.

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

### Batch 12 (2026-07-03) — 5 items
- [DONE] a11y-01: useFocusTrap hook (focus trap for modals, WCAG 2.2)
- [DONE] fmga-01: createTransitionVariants factory (Framer Motion game animation presets)
- [DONE] seo-01: createPageMetadata factory (Next.js 16 SEO metadata)
- [DONE] vcp-01: createContextHook factory (typed context + hook pairs)
- [DONE] cwv-01: trackWebVital utility (Core Web Vitals tracking with thresholds)

### Batch 13 (2026-07-04) — 5 items (NUEVOS patrones de skills no cubiertas)
- [DONE] wcr-01: createConnectionStatusConfig (WebSocket connection state → Spanish UI labels)
- [DONE] grv-01: createVerificationReducer (game result verification state machine reducer)
- [DONE] rns-01: formatPlayerName (RNS name + address truncation fallback)
- [DONE] stn-01: createToastPromiseConfig (Sileo toast promise config factory)
- [DONE] a11y-02: getFocusableElements (DOM helper for focusable elements, WCAG 2.2)

### Batch 14 (2026-07-04) — 5 items (re-implementación desde main, batches 9-10 no mergeados)
- [DONE] tq-01: usePendingMutations (useMutationState for shared pending states)
- [DONE] tq-02: createSuspenseQueryOptions (useSuspenseQuery options factory)
- [DONE] nbp-01: withServerRethrow (unstable_rethrow wrapper for Server Components)
- [DONE] nbp-02: scheduleAfterResponse (after() non-blocking post-response utility)
- [DONE] vrbp-01: createCancellableCache (cacheSignal + cache for RSC fetch cancellation)

### Pendiente
- Items 4, 7, 8, 9, 10-15: NOT_IMPL (10 items reciclados para iteración continua)
- Items 1, 2, 3, 5, 6, 16-20: DONE (batch 14 + batch 13)
- Próximo batch: implementar 5 de los 10 NOT_IMPL restantes
