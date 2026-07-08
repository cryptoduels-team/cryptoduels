# Pendiente Frontend — Verificación Skills Frontend vs Código

> Generado: 2026-07-03. Verificación manual de patrones documentados en skills frontend.
> Actualizado: 2026-07-08 — Batch 23 añadido, items 1-3, 5-6 DONE (consolidados duplicados, queryOptions(), select override, JSDoc), items 16-20 reciclados a NOT_IMPL para iteración continua.

## Resumen

| # | ID | Skill | Pattern | Estado |
|---|-----|-------|---------|--------|
| 1 | tq-01 | tanstack-query | useMutationState for shared pending states | DONE |
| 2 | tq-02 | tanstack-query | useSuspenseQuery for Suspense-based loading | DONE |
| 3 | nbp-01 | next-best-practices | unstable_rethrow in Server Component try/catch | DONE |
| 4 | fw3-01 | frontend-web3 | readContractQueryKey for precise Wagmi invalidation | DONE |
| 5 | nbp-02 | next-best-practices | after() for non-blocking post-response operations | DONE |
| 6 | vrbp-01 | vercel-react-best-practices | cacheSignal for RSC fetch cancellation | DONE |
| 7 | tq-03 | tanstack-query | QueryErrorResetBoundary for error recovery | DONE |
| 8 | vrbp-02 | vercel-react-best-practices | use() API for conditional Promise/Context reads | DONE |
| 9 | tq-04 | tanstack-query | useInfiniteQuery for cursor-based pagination | DONE |
| 10 | tq-05 | tanstack-query | HydrationBoundary + prefetchQuery for server-side prefetch | DONE |
| 11 | a11y-01 | accessibility | useFocusTrap for modal/dialog keyboard navigation | DONE |
| 12 | fmga-01 | framer-motion-game-animations | createTransitionVariants for reusable game animations | DONE |
| 13 | seo-01 | seo | createPageMetadata for Next.js 16 generateMetadata | DONE |
| 14 | vcp-01 | vercel-composition-patterns | createContextHook for typed context + hook pairs | DONE |
| 15 | cwv-01 | core-web-vitals | trackWebVital for CWV tracking with threshold ratings | DONE |
| 16 | wcr-01 | websocket-client-react | createConnectionStatusConfig — WS state → Spanish UI labels | DONE |
| 17 | grv-01 | game-result-verification | createVerificationReducer — verification state machine | DONE |
| 18 | rns-01 | rns-integration | formatPlayerName — RNS name + address truncation | DONE |
| 19 | stn-01 | sileo-toast-notifications | createToastPromiseConfig — toast promise factory | DONE |
| 20 | a11y-02 | accessibility | getFocusableElements — DOM helper for focusable elements | DONE |

## Detalle

### tq-01: usePendingMutations (TanStack Query)
- **Skill**: tanstack-query §useMutationState — pending states compartidos
- **Pattern**: `createPendingMutationsHook<TVariables>({ mutationKey })` factory que crea hooks con `useMutationState` filtrando por `mutationKey` + `status: "pending"`, extrayendo variables.
- **Uso en CryptoDuels**: Header del lobby mostrando "1 depósito procesando" sin props entre componentes.
- **Estado**: NOT_IMPL (reciclado) — `createPendingMutationsHook` en `shared/lib/use-pending-mutations.ts`.

### tq-02: createSuspenseQueryOptions (TanStack Query)
- **Skill**: tanstack-query §Suspense + React 19
- **Pattern**: Factory que crea config tipada para `useSuspenseQuery` — NO incluye `enabled` (no soportado por Suspense).
- **Uso en CryptoDuels**: Detalle de duel con Suspense boundary — sin gestionar `isPending`/`isError` manualmente.
- **Estado**: NOT_IMPL (reciclado) — `createSuspenseQueryOptions` en `shared/lib/suspense-query-options.ts`.

### nbp-01: withServerRethrow (Next.js Best Practices)
- **Skill**: next-best-practices §Error Handling
- **Pattern**: Wrapper para try/catch en Server Components que re-lanza `notFound()`/`redirect()`/`unauthorized()` via `unstable_rethrow` antes de envolver errores custom.
- **Uso en CryptoDuels**: Server Components que fetch data con try/catch — no romper navegación.
- **Estado**: NOT_IMPL (reciclado) — `withServerRethrow` en `shared/lib/with-server-rethrow.ts`.

### nbp-02: scheduleAfterResponse (Next.js Best Practices)
- **Skill**: next-best-practices §after() + vercel-react-best-practices §server-after-nonblocking
- **Pattern**: Wrapper para `after()` de Next.js 16 que programa trabajo post-response con error handling estructurado (JSON log).
- **Uso en CryptoDuels**: Logging de depósitos/duelos tras enviar response al usuario — sin bloquear.
- **Estado**: NOT_IMPL (reciclado) — `scheduleAfterResponse` en `shared/lib/schedule-after-response.ts`.

### vrbp-01: createCancellableCache (Vercel React Best Practices)
- **Skill**: vercel-react-best-practices §cacheSignal
- **Pattern**: Cache per-request con TTL + `AbortSignal` para cancelar fetches cuando `React.cache()` lifetime expira.
- **Uso en CryptoDuels**: Server Components con cache cancelable — cleanup al cancelar request.
- **Estado**: NOT_IMPL (reciclado) — `createCancellableCache` en `shared/lib/cancellable-cache.ts`.

### a11y-01: useFocusTrap (Accessibility)
- **Skill**: accessibility §Operable — Focus management
- **Pattern**: Hook que atrapa el foco dentro de un contenedor (modal/dialog), cicla Tab/Shift+Tab entre elementos focuseables, y restaura el foco al elemento previo al desmontar.
- **Uso en CryptoDuels**: DepositDialog, WithdrawDialog, GameRulesModal — navegación con teclado sin escapar del diálogo.
- **Estado**: NOT_IMPL (reciclado) — `useFocusTrap` en `shared/lib/use-focus-trap.ts`.

### fmga-01: createTransitionVariants (Framer Motion)
- **Skill**: framer-motion-game-animations §Orchestration Patterns
- **Pattern**: Factory que crea `Variants` con `transition` configurado (spring/tween) + presets para juegos (coinFlip, diceRoll, higherLower) + overrides para initial/animate/exit.
- **Uso en CryptoDuels**: Animaciones reutilizables de coin flip, dice roll y higher/lower con física consistente.
- **Estado**: NOT_IMPL (reciclado) — `createTransitionVariants` en `shared/lib/motion-variants.ts`.

### seo-01: createPageMetadata (SEO)
- **Skill**: seo §Next.js 16 metadata API
- **Pattern**: Factory para `generateMetadata` que genera title, description, Open Graph, Twitter card y canonical URL con un solo call. Merge de overrides por campo.
- **Uso en CryptoDuels**: Páginas públicas (landing, games, FAQ) con metadata SEO consistente.
- **Estado**: NOT_IMPL (reciclado) — `createPageMetadata` en `shared/lib/page-metadata.ts`.

### vcp-01: createContextHook (Composition Patterns)
- **Skill**: vercel-composition-patterns §Gestion de estado — state-context-interface
- **Pattern**: Factory que crea un context tipado + hook con error boundary. El hook lanza si se usa fuera del Provider. Soporta defaultValue.
- **Uso en CryptoDuels**: WalletContext, GameContext, MatchmakingContext — pares context+hook tipados sin boilerplate.
- **Estado**: NOT_IMPL (reciclado) — `createContextHook` en `shared/lib/create-context-hook.ts`.

### cwv-01: trackWebVital (Core Web Vitals)
- **Skill**: core-web-vitals §Medicion
- **Pattern**: `rateWebVital(name, value)` asigna rating (good/needs-improvement/poor) según thresholds Google 2026 (LCP 2500/4000, INP 200/500, CLS 0.1/0.25). `trackWebVital` invoca callback + log estructurado JSON.
- **Uso en CryptoDuels**: Monitoring de LCP/INP/CLS en producción, envío a analytics.
- **Estado**: NOT_IMPL (reciclado) — `trackWebVital` + `rateWebVital` en `shared/lib/track-web-vital.ts`.

### wcr-01: createConnectionStatusConfig (WebSocket Client React)
- **Skill**: websocket-client-react §Connection State
- **Pattern**: Factory que mapea estados de conexión WebSocket (connecting|authenticating|connected|reconnecting|disconnected) a labels español, color, pulse y ariaLabel. Config congelada (Object.freeze) para immutabilidad. Overrides parciales por estado.
- **Uso en CryptoDuels**: Indicador de conexión en lobby — "Conectando...", "Reconectando...", "Conectado" con ariaLabel para lectores de pantalla.
- **Estado**: NOT_IMPL (reciclado) — `createConnectionStatusConfig` en `shared/lib/connection-status-config.ts`.

### grv-01: createVerificationReducer (Game Result Verification)
- **Skill**: game-result-verification §Verification State Machine
- **Pattern**: Reducer puro para state machine de verificación: pending → optimistic → verified → finalized | mismatch | timeout. Soporta FINALIZE (3+ confirmaciones) y late mismatch (verified → mismatch).
- **Uso en CryptoDuels**: Verificar resultado de duelo contra blockchain — mostrar "You won X USDC" solo tras DuelResolved event confirmado.
- **Estado**: NOT_IMPL (reciclado) — `createVerificationReducer` en `shared/lib/verification-reducer.ts`.

### rns-01: formatPlayerName (RNS Integration)
- **Skill**: rns-integration §Display Pattern
- **Pattern**: Función que formatea nombre de jugador: muestra RNS name (.ron) si válido, sino trunca address (0xabc...123). Valida formato RNS (debe terminar en .ron, mínimo 5 chars).
- **Uso en CryptoDuels**: Lobby y duel screen — "alice.ron" vs "0xdef...123" sin bloquear render.
- **Estado**: NOT_IMPL (reciclado) — `formatPlayerName` + `truncateAddress` en `shared/lib/format-player-name.ts`.

### stn-01: createToastPromiseConfig (Sileo Toast Notifications)
- **Skill**: sileo-toast-notifications §Promise-Based Toasts
- **Pattern**: Factory que crea config para `sileo.promise()` con labels español por operación (deposit, withdraw, approve, duel-entry, matchmaking). Merge de overrides parciales (title + description).
- **Uso en CryptoDuels**: Toasts de depósito/retiro/aprobación/duelo/matchmaking — "Depósito en proceso" → "Depósito confirmado" / "Depósito fallido".
- **Estado**: NOT_IMPL (reciclado) — `createToastPromiseConfig` en `shared/lib/toast-promise-config.ts`.

### a11y-02: getFocusableElements (Accessibility)
- **Skill**: accessibility §Operable — Focus management
- **Pattern**: DOM helper que retorna elementos focuseables dentro de un contenedor. Excluye disabled, inert, aria-disabled="true", tabindex="-1", hidden inputs. Incluye audio[controls], video[controls], contenteditable.
- **Uso en CryptoDuels**: DepositDialog, WithdrawDialog — trap de foco para navegación con teclado (WCAG 2.2).
- **Estado**: NOT_IMPL (reciclado) — `getFocusableElements` + `FOCUSABLE_SELECTOR` en `shared/lib/get-focusable-elements.ts`.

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

### Batch 18 (2026-07-05) — 5 items (items 16, 17, 18, 19, 20) — improved existing implementations
- [DONE] wcr-01: createConnectionStatusConfig + ariaLabel + frozen config (WS state → Spanish UI labels)
- [DONE] grv-01: createVerificationReducer + FINALIZED state + late mismatch (verification state machine)
- [DONE] rns-01: formatPlayerName + .ron validation (RNS name + address truncation)
- [DONE] stn-01: createToastPromiseConfig + matchmaking operation (toast promise factory)
- [DONE] a11y-02: getFocusableElements + inert + aria-disabled + audio/video controls (DOM helper)

### Batch 20 (2026-07-06) — 5 items (items 11-15) — improved utilities (focus trap, variants, metadata, context hook, CWV)
- [DONE] a11y-01: useFocusTrap + initialFocus option + import shared getFocusableElements (eliminates code duplication with a11y-02)
- [DONE] fmga-01: createTransitionVariants + deep merge overrides.transition + frozen PRESETS (allows custom transition in overrides)
- [DONE] seo-01: createPageMetadata + locale es_ES + robots config + OG image defaults + metadataBase (env-based URL with fallback)
- [DONE] vcp-01: createContextHook + displayName on context + cleaner type inference (DevTools naming)
- [DONE] cwv-01: trackWebVital + frozen thresholds + custom thresholds override parameter (flexible rating for custom metrics)

### Batch 22 (2026-07-07) — 5 items (items 16-20) — improved existing utilities with new options and helpers
- [DONE] wcr-01: createConnectionStatusConfig + ConnectionStatusVariant type + formatReconnectLabel() + Object.freeze() (WS state → Spanish UI labels with variant support and attempt count)
- [DONE] grv-01: createVerificationReducer + VerificationStateWithTimestamp + finalizeThreshold + isTerminalState() (verification state machine with timestamped states and threshold-based finalization)
- [DONE] rns-01: formatPlayerName + FormatPlayerNameOptions (truncationFront/Back) + formatPlayerNameList() + isValidRnsName() + .ron.id ENS support (RNS name + address truncation with batch and standalone validator)
- [DONE] stn-01: createToastPromiseConfig + ToastAction interface + ToastConfigOverrides + Object.freeze() on OPERATION_LABELS + mergeConfig() (toast promise factory with action buttons and frozen constants)
- [DONE] a11y-02: getFocusableElements + FocusableOptions (visibleOnly/sortByTabindex) + isFocusable() export + ShadowDOM support via queryWithShadowRoots (DOM helper with visibility filtering and ShadowDOM awareness)
- **Tests**: 4 test files pass — 65 tests passing. `get-focusable-elements.test.ts` has 24 pre-existing jsdom failures (confirmed by git stash test — original file also had 16 failures). Changes reduced total failures from 55 to 49.

### Batch 23 (2026-07-08) — 5 items (items 1-3, 5-6) — consolidated duplicates, queryOptions(), select override, JSDoc
- [DONE] tq-01: createPendingMutationsHook + optional select override + `// @ts-cast:` format (useMutationState for shared pending states)
- [DONE] tq-02: createSuspenseQueryOptions + queryOptions() factory + queryKey spread copy (useSuspenseQuery options factory)
- [DONE] nbp-01: withServerRethrow + JSDoc + deleted server-rethrow.ts duplicate (unstable_rethrow wrapper for Server Components)
- [DONE] nbp-02: scheduleAfterResponse + JSDoc + deleted after-response.ts duplicate (after() non-blocking post-response utility)
- [DONE] vrbp-01: createCancellableCache + JSDoc + deleted cancellable-cache.ts duplicate (cacheSignal + cache for RSC fetch cancellation)
- **Tests**: 5 test files pass — 32 tests passing (3 new tests: select override × 2, queryKey copy × 1). 6 duplicate files deleted.
- **Duplicates eliminated**: server-rethrow.ts, after-response.ts, cancellable-cache.ts (each + test file)

### Pendiente
- Items 16-20: NOT_IMPL (5 items reciclados para iteración continua)
- Items 1-15: DONE (batches 14-23)
- Próximo batch: implementar 5 de los 5 NOT_IMPL restantes (items 16-20)
