# Verify-skills — Grupo frontend (2026-11-18)

Run: `update-skills --deep --group frontend` en la rama
`cryptoduels-team/auto-a-skills-frontend-run-13-20261116T2300`, PR #1724.

Método: 4 sub-agentes read-only, uno por porción de las 23 skills del grupo, ejecutando
`verify-skills` inline (`--no-agents`) contra el código real. Cada regla se contrastó con
`rg`/`read`; los falsos positivos se descartaron con su motivo y quedan anotados abajo.
Total reglas evaluadas: 323.

## Resumen consolidado

| Skill | OK | Viol | NImpl | Drift | Unk | Discovery | Coverage | Estado |
|---|---|---|---|---|---|---|---|---|
| agentation | 6 | 0 | 0 | 0 | 1 | 0 | 100% | Completo |
| agentation-self-driving | 10 | 0 | 0 | 0 | 0 | 0 | 100% | Completo |
| core-web-vitals | 6 | 0 | 8 | 0 | 1 | 0 | 43% | Parcial |
| gsap-core | 20 | 0 | 0 | 0 | 0 | 0 | 100% | Completo |
| gsap-performance | 13 | 0 | 7 | 0 | 2 | 0 | 65% | Parcial |
| gsap-plugins | 10 | 0 | 3 | 0 | 0 | 5 | 77% | Parcial |
| gsap-react | 14 | 0 | 2 | 0 | 0 | 0 | 88% | Completo |
| gsap-scrolltrigger | 12 | 0 | 0 | 0 | 5 | 0 | 71% | Parcial |
| gsap-utils | 4 | 0 | 11 | 0 | 0 | 0 | 27% | Pre-impl |
| next-best-practices | 8 | 2 | 2 | 0 | 0 | 0 | 67% | Violation |
| next-cache-components | 4 | 0 | 8 | 0 | 0 | 0 | 33% | Pre-impl |
| next-upgrade | 12 | 0 | 2 | 0 | 0 | 0 | 86% | Completo |
| nextjs-rate-limiting-protection | 14 | 0 | 0 | 0 | 0 | 0 | 100% | Completo |
| nextjs16-skills | 12 | 0 | 0 | 0 | 0 | 0 | 100% | Completo |
| pwa-mobile-optimization | 12 | 2 | 1 | 0 | 0 | 0 | 80% | Violation |
| react-doctor | 8 | 0 | 2 | 0 | 0 | 21 | 80% | Parcial |
| shadcn-ui | 4 | 0 | 0 | 0 | 0 | 0 | 100% | Completo |
| sileo-toast-notifications | 13 | 0 | 1 | 0 | 1 | 0 | 87% | Parcial |
| tailwind-v4-shadcn | 13 | 0 | 0 | 0 | 0 | 0 | 100% | Completo |
| tanstack-query | 10 | 0 | 3 | 0 | 0 | 0 | 77% | Parcial |
| tanstack-table | 13 | 1 | 3 | 0 | 0 | 0 | 81% | Violation |
| vercel-composition-patterns | 12 | 0 | 3 | 0 | 0 | 0 | 80% | Parcial |
| vercel-react-best-practices | 19 | 0 | 0 | 0 | 0 | 0 | 100% | Completo |

## VIOLATION — 3 encontradas, 0 introducidas por este PR

Todas son deuda de código contra reglas que ya existían; el refresh de hoy solo las hizo
visibles al corregir el `expect`/`target` de las reglas.

- [ ] `tanstack-table/stock-features-only` — **error** — `apps/web/src/wallet/balance/TransactionList.tsx:41`
      pasa `features: stockFeatures` sin mezclar `coreRowModelsFeature`. `shared/ui/DataTable.tsx:19-21`
      define `DATASET_FEATURES = { ...stockFeatures, ...coreRowModelsFeature }` y lo hace bien, pero
      `TransactionList` no usa ese camino. Consecuencia: `getRowModel()` revienta en runtime si
      `transactionColumns` no aporta la capability. Ningún test lo cubre hoy.
- [ ] `next-best-practices/anti-pattern/use-search-params-no-suspense` — **warn** —
      `apps/web/src/lobby/ui/LobbyContentInner.tsx:146` y `apps/web/src/duels/ui/DuelContent.tsx:75`
      llaman `useSearchParams()` sin `<Suspense>`. Los Live* (`LiveMatchmaking.tsx:75`,
      `LiveDuelContent.tsx:101`) sí lo envuelven: falta el mismo trato en los dos internos.
- [ ] `pwa-mobile-optimization/anti-pattern/duplicate-manifest` — **warn** —
      `apps/web/public/manifest.json:5` declara `start_url: "/lobby"` como manifest estático
      duplicado. `app/manifest.ts` genera el manifest y gana; el estático sobra.

## AVISOS — config real, no violaciones de regla

- [ ] `pwa-mobile-optimization/config/manifest-icons` — **warn** — `apps/web/app/manifest.ts:13`
      declara `icons: []`. Bloquea instalabilidad real en móvil; es el gap conocido del PWA.
- [ ] `next-best-practices/anti-pattern/suppress-hydration-attr` — **warn** —
      `apps/web/app/layout.tsx:68` usa `suppressHydrationWarning` en `<html>` para las CSS
      variables de fuente. La skill recomienda aislar el mismatch; aquí el atributo es legítimo
      para el tema, queda como nota.

## NOT_IMPL — 56 reglas, con evidencia

Son patrones que la skill documenta y el código todavía no aplica. No bloquean: una regla sin
implementación es cobertura futura, no defecto.

### core-web-vitals (8)

- [ ] `pattern/preload-lcp` — no hay `<link rel="preload">` de la imagen LCP; solo `preconnect` en `app/layout.tsx:74,79`
- [ ] `pattern/image-sizes` — no hay `sizes` de `next/image` en la landing (usa `<img>`)
- [ ] `anti-pattern/client-above-fold` — `(interactive)/page.tsx:9` importa `LandingSmoothProvider` (`'use client'`), envolviendo la landing en un client boundary
- [ ] `pattern/suspense-skeleton-dimensioned` — 0 `<Suspense>` con fallback dimensional en la landing
- [ ] `pattern/web-vitals-component` — 0 `useReportWebVitals` (la medición vive en `scripts/measure-web-vitals.mjs`)
- [ ] `pattern/activity-hidden` — 0 `<Activity mode="hidden">`
- [ ] `config/partial-prefetching` — depende de `cacheComponents`, que está OFF
- [ ] `security/ghsa-cache-confusion-pattern` — N/A: no hay `use cache` en el árbol

### gsap-performance (7)

- [ ] `config-gsap-config` — `gsap.config()` no se llama en runtime; solo está en comentarios de `gsap-config.ts`
- [ ] `config-force3d` — `force3D` idem
- [ ] `config-autosleep` — `autoSleep` idem
- [ ] `config-lag-smoothing` — `lagSmoothing` idem
- [ ] `config-ticker-fps` — `ticker.fps` no configurado
- [ ] `pattern-ticker-remove` — 0 `ticker.remove`
- [ ] `pattern-headless-mode` — 0 `headless`

### gsap-utils (11)

- [ ] `pattern-maprange-function-form`, `pattern-vcf-maprange` — 0 `mapRange`
- [ ] `pattern-omit-value-form` — 0 `gsap.utils.clamp`
- [ ] `pattern-random-function-form` — 0 `random`
- [ ] `pattern-snap-tiers` — 0 `snap`
- [ ] `pattern-distribute-stagger` — 0 `distribute`
- [ ] `pattern-selector-scope` — 0 `selector(`
- [ ] `pattern-pipe-chaining` — 0 `pipe(`
- [ ] `pattern-wrap-array` — 0 `wrap(`
- [ ] `pattern-wrappyoyo` — 0 `wrapYoyo`
- [ ] `pattern-unitize` — 0 `unitize`/`getUnit`

Único uso real hoy: `gsap.utils.toArray` en `ScrollReveal.tsx:38` y `StatsCounter.tsx:30`.

### gsap-react (2) / gsap-plugins (3)

- [ ] `gsap-react/pattern-context-safe` — 0 `contextSafe` en `apps/web`
- [ ] `gsap-react/pattern-headless-mode` — 0 `headless`
- [ ] `gsap-plugins/pattern-flip-from` — 0 `Flip`
- [ ] `gsap-plugins/pattern-scramble-text-web3` — 0 `scrambleText`
- [ ] `gsap-plugins/pattern-observer-swipe` — 0 `Observer`

### next-cache-components (8)

- [ ] `anti-pattern/headers-in-cache`, `anti-pattern/connection-anti-pattern`, `pattern/cache-tag-limits`, `pattern/cache-life-profiles`, `pattern/update-tag-server-action-only`, `pattern/revalidate-tag-profile`, `anti-pattern/seconds-becomes-dynamic`, `security/sa-edge-unbounded-payload` — el proyecto no usa `use cache`, `cacheTag`, `cacheLife`, `updateTag`, `revalidateTag` ni Server Actions: `cacheComponents` está OFF

### next-best-practices (2) / next-upgrade (2)

- [ ] `pattern/use-cache-error-boundary` — 0 `unstable_catchError`
- [ ] `pattern/next-image` — 0 `next/image` (el repo usa `<img>` / `ImageResponse`)
- [ ] `next-upgrade/config/image-domains` — 0 `images.domains` y 0 `images.remotePatterns`
- [ ] `next-upgrade/config-typegen` — el script existe (`type-check: "next typegen && tsc --noEmit"`) pero no como comando propio

### tanstack-query (3) / tanstack-table (3)

- [ ] `query-options` — `queryOptions()` no se usa en producción; `shared/lib/query-options.ts` solo exporta `staleTimes`
- [ ] `mutation-invalidation` — no hay `useMutation` con `onSuccess`/`onSettled`; las mutaciones van por wagmi `writeContractAsync`
- [ ] `pattern-promise-toasts` — `toast.promise` solo existe en el wrapper, sin call sites
- [ ] `tanstack-table/nested-table-objects-subscribe` — 0 `Subscribe`/`useSelector` de TanStack Table
- [ ] `tanstack-table/virtualization-no-strict` — 0 `useVirtualizer`
- [ ] `tanstack-table/query-coordination` — las tablas reciben `TData[]` por props, sin `useQuery` alimentándolas

### vercel-composition-patterns (3) / react-doctor (2) / pwa (1)

- [ ] `cache-signal` — 0 `cacheSignal`
- [ ] `compound-components` — 0 compound components con Context
- [ ] `actions-composition` — 0 `useActionState`
- [ ] `react-doctor/pattern-use-action-state` — 0 `useActionState`
- [ ] `react-doctor/pattern-suppress-inline` — 0 `suppressHydrationWarning` en `src/`
- [ ] `pwa-mobile-optimization/pattern/notification-tag` — no hay push notifications activas; `tag:` solo en un test

## Falsos positivos descartados

- [ ] `gsap-plugins/anti-pattern-club-gsap-required` — regla `discovery` sobre el propio SKILL.md, no sobre código
- [ ] `gsap-plugins/version-splittext` y `version-splittext-breaking` — `discovery` sin target de código
- [ ] `gsap-scrolltrigger/anti-pattern-server-component` — target `apps/web/src/app/**` muerto (el árbol es `apps/web/app/`); el WARN de `validate:skills` es preexistente y ajeno a este PR
- [ ] `gsap-plugins/config-usegsap-cleanup` — el cleanup existe (`split.revert()` en `HeroReveal.tsx:179`)
- [ ] `next-upgrade/anti-pattern/biome-eslint-codemod` — el match de `eslint-config-next` es el paquete de reglas, no el script `eslint .`
- [ ] `react-doctor/three-period-ellipsis` — regex ambigua (spread vs texto); no se marca violación sin lectura manual
- [ ] `sileo/anti-pattern-sticky-no-dismiss` — el código sí implementa `duration: null` (`toast.ts:217`); la regla está mal nombrada, no violada
- [ ] `sileo/anti-pattern-irreversible-action` — sin call sites de toast en flujos de approval/deposit; no verificable por grep, sin evidencia de violación

## Confirmaciones del refresh contra el código

- [x] GSAP vive solo en `apps/web/src/landing/`; `games/`/`duels/`/`lobby/` usan `motion/react`
- [x] `gsap-config.ts` registra plugins después de resolver imports dinámicos (`:108`)
- [x] `next` pinneado a `16.4.5` exacto en `apps/web/package.json:51`
- [x] `cacheComponents` ausente de `next.config.mjs` — la afirmación "ya activo" del refresh anterior era falsa y quedó corregida
- [x] `proxy.ts` exporta `proxy` por defecto con CSP nonce
- [x] `withSerwist` clásico + `SERWIST_SUPPRESS_TURBOPACK_WARNING` + skip en Vercel (sin SW en producción)
- [x] `createDistributedLimiter` en `apps/web`, GCRA + HMAC en el worker, 0 rastros de Upstash
- [x] `react-doctor` no está en ningún `package.json` (se corre por `pnpm dlx`)
- [x] `LazyToaster.tsx` con `ssr: false`; wrapper en `shared/lib/toast.ts` con `MAX_TOASTS = 3`
- [x] Cero `useMemo`/`useCallback`/`forwardRef` en `apps/web/src`
- [x] Cero hex literals en className; tokens en `app/tokens/theme.css`
- [x] `cn` desde `@/shared/lib/cn` (clsx + tailwind-merge); `radix-ui` unificado
- [x] `shared/lib/query-client.ts` + `get-query-client.ts` + `query-keys.ts` existen y son el camino real

## Notas del run

- Los cuatro sub-agentes reportaron que `verify-skills` **no expone un CLI**: es un procedimiento
  en `SKILL.md` que se ejecuta inline. Ninguno pudo invocar un binario; los cuatro siguieron la
  metodología del documento a mano. Hallazgo a corregir en la skill `verify-skills` (fuera del
  grupo frontend): o se publica el runner, o el prompt de las automatizaciones deja de sugerir
  una ruta ejecutable.
- Coverage bajo en `gsap-utils` (27%) y `next-cache-components` (33%) no es un defecto del
  refresh: son librerías documentadas por delante del uso real del repo.
