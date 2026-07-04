# Pendiente Frontend — Verificación Skills Frontend vs Código

> Generado: 2026-07-03. Verificación manual de patrones documentados en skills frontend.
> Actualizado: 2026-07-04 — Batch 16 añadido, items 11-15 DONE, items 1/2/3/5/6/16-20 reciclados a NOT_IMPL para iteración continua.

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

### tq-01: usePendingMutations (TanStack Query)
- **Skill**: tanstack-query §useMutationState — pending states compartidos
- **Pattern**: `createPendingMutationsHook<TVariables>({ mutationKey })` factory que crea hooks con `useMutationState` filtrando por `mutationKey` + `status: "pending"`, extrayendo variables.
- **Uso en CryptoDuels**: Header del lobby mostrando "1 depósito procesando" sin props entre componentes.
- **Estado**: DONE — `createPendingMutationsHook` en `shared/lib/use-pending-mutations.ts`.

### tq-02: createSuspenseQueryOptions (TanStack Query)
- **Skill**: tanstack-query §Suspense + React 19
- **Pattern**: Factory que crea config tipada para `useSuspenseQuery` — NO incluye `enabled` (no soportado por Suspense).
- **Uso en CryptoDuels**: Detalle de duel con Suspense boundary — sin gestionar `isPending`/`isError` manualmente.
- **Estado**: DONE — `createSuspenseQueryOptions` en `shared/lib/suspense-query-options.ts`.

### nbp-01: withServerRethrow (Next.js Best Practices)
- **Skill**: next-best-practices §Error Handling
- **Pattern**: Wrapper para try/catch en Server Components que re-lanza `notFound()`/`redirect()`/`unauthorized()` via `unstable_rethrow` antes de envolver errores custom.
- **Uso en CryptoDuels**: Server Components que fetch data con try/catch — no romper navegación.
- **Estado**: DONE — `withServerRethrow` en `shared/lib/with-server-rethrow.ts`.

### nbp-02: scheduleAfterResponse (Next.js Best Practices)
- **Skill**: next-best-practices §after() + vercel-react-best-practices §server-after-nonblocking
- **Pattern**: Wrapper para `after()` de Next.js 16 que programa trabajo post-response con error handling estructurado (JSON log).
- **Uso en CryptoDuels**: Logging de depósitos/duelos tras enviar response al usuario — sin bloquear.
- **Estado**: DONE — `scheduleAfterResponse` en `shared/lib/schedule-after-response.ts`.

### vrbp-01: createCancellableCache (Vercel React Best Practices)
- **Skill**: vercel-react-best-practices §cacheSignal
- **Pattern**: Cache per-request con TTL + `AbortSignal` para cancelar fetches cuando `React.cache()` lifetime expira.
- **Uso en CryptoDuels**: Server Components con cache cancelable — cleanup al cancelar request.
- **Estado**: DONE — `createCancellableCache` en `shared/lib/cancellable-cache.ts`.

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

### Batch 17 (2026-07-04) — 5 items (items 1, 2, 3, 5, 6)
- [DONE] tq-01: createPendingMutationsHook (useMutationState for shared pending states)
- [DONE] tq-02: createSuspenseQueryOptions (useSuspenseQuery options factory)
- [DONE] nbp-01: withServerRethrow (unstable_rethrow wrapper for Server Components)
- [DONE] nbp-02: scheduleAfterResponse (after() non-blocking post-response utility)
- [DONE] vrbp-01: createCancellableCache (cacheSignal + cache for RSC fetch cancellation)

### Pendiente
- Items 4, 7, 8, 9, 10, 11, 16-20: NOT_IMPL (10 items reciclados para iteración continua)
- Items 1, 2, 3, 5, 6, 12, 13, 14, 15: DONE (batches 16-17)
- Próximo batch: implementar 5 de los 10 NOT_IMPL restantes
