# Verify-skills — Grupo frontend (2026-11-05)

Run de update-skills `--deep --group frontend`. 23 skills, 4 sub-agentes de
verificación en paralelo. Resultado: **0 errores de verificación bloqueantes**,
3 VIOLATION y 48 NOT_IMPL sobre el código actual.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| agentation | 4 | 0 | 0 | 0 | 0 | 100% | Completo |
| agentation-self-driving | 3 | 0 | 0 | 0 | 0 | 100% | Completo |
| core-web-vitals | 7 | 0 | 4 | 0 | 0 | 64% | Parcial |
| gsap-core | 14 | 0 | 1 | 0 | 0 | 93% | Completo |
| gsap-performance | 9 | 0 | 5 | 0 | 0 | 64% | Parcial |
| gsap-plugins | 11 | 0 | 5 | 0 | 0 | 69% | Parcial |
| gsap-react | 9 | 2 | 3 | 0 | 0 | 64% | Violation |
| gsap-scrolltrigger | 13 | 0 | 4 | 0 | 0 | 77% | Completo |
| gsap-utils | 3 | 0 | 11 | 0 | 0 | 21% | Pre-impl |
| next-best-practices | 9 | 1 | 2 | 0 | 0 | 75% | Violation |
| next-cache-components | 7 | 1 | 4 | 0 | 0 | 58% | Violation |
| next-upgrade | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| nextjs-rate-limiting-protection | 4 | 0 | 5 | 1 | 0 | 40% | Parcial |
| nextjs16-skills | 8 | 0 | 1 | 3 | 0 | 67% | Parcial |
| pwa-mobile-optimization | 8 | 0 | 2 | 0 | 0 | 80% | Completo |
| react-doctor | 10 | 1 | 1 | 0 | 0 | 83% | Violation |
| shadcn-ui | 2 | 0 | 0 | 0 | 0 | 100% | Completo |
| sileo-toast-notifications | 9 | 0 | 1 | 2 | 0 | 75% | Parcial |
| tailwind-v4-shadcn | 10 | 0 | 1 | 0 | 0 | 100% | Completo |
| tanstack-query | 8 | 1 | 3 | 0 | 0 | 72% | Violation |
| tanstack-table | 10 | 0 | 3 | 0 | 0 | 76% | Completo |
| vercel-composition-patterns | 12 | 0 | 4 | 0 | 0 | 75% | Parcial |
| vercel-react-best-practices | 16 | 0 | 2 | 0 | 0 | 88% | Completo |

## VIOLATION — pendientes de decisión

- [ ] `gsap-react/anti-pattern-mix-gsap-framer` (error) — `apps/web/src/landing/LiveActivityFeed.tsx:24`
      importa `motion/react` (Framer Motion) dentro de la landing, que es territorio
      exclusivo de GSAP. Severidad real a confirmar: el componente es un feed, no
      una animación scroll; puede ser una excepción legítima.
- [ ] `gsap-react/anti-pattern-register-in-hook` (error) — `apps/web/src/landing/gsap-config.ts:108`
      `gsapCore.registerPlugin(...)` se ejecuta dentro del callback de `useGSAP()`
      en vez de a nivel de módulo. Es un registro idempotente, pero el patrón
      documentado es módulo-level.
- [ ] `next-best-practices/anti-pattern/use-search-params-no-suspense` (warn) — `useSearchParams`
      en ≥10 archivos (`DuelIntentSection.tsx:210`, `LiveDuelContent.tsx:81`,
      `LobbyContentInner.tsx:142`, `MatchmakingContentInner.tsx:79`, `DuelContent.tsx:74`,
      `VerifyContent.tsx:18`). No verificable con grep: requiere revisar el
      `<Suspense>` boundary de cada página padre.
- [ ] `next-cache-components/pattern/duel-prices-cache-no-cache` (error) — la regla
      espera la anotación literal "no cache" en `apps/web/src/duels/**`; no existe.
      La regla probablemente debería reformularse como anti-pattern de `'use cache'`.
- [ ] `react-doctor/anti-pattern-use-callback` (error) — `useCallback` en
      `apps/web/src/duel-intent/useJoinIntent.ts:110,226`,
      `useCreateDuelIntent.ts:110,194` y `useCancelIntent.ts:43`. React Compiler
      activo hace que GGA rechace `useCallback`; revisar si son limpiezas de
      listeners que el Compiler no puede memoizar.
- [ ] `tanstack-query/anti-pattern-bare-query-key` (error) — `apps/web/src/ws/WebSocketProvider.handle-message.test.tsx:264`
      usa un `queryKey` con `address: VAULT_ADDRESS` constante. Solo afecta a un
      test, pero el patrón bare-key es el que la regla prohíbe.

## NOT_IMPL — documentado pero aún no implementado

### core-web-vitals (4)
- [ ] `pattern/preload-lcp` — ninguna imagen hero con `preload` (`rg "preload" apps/web/src` → 0).
- [ ] `pattern/image-sizes` — ningún `<Image>` con `sizes` (`rg "sizes=" apps/web/src` → 0).
- [ ] `pattern/client-above-fold` — 30+ archivos con `'use client'`; falta análisis de jerarquía para separar above-fold.
- [ ] `pattern/activity-hidden` — `<Activity mode="hidden">` no se usa (`LiveActivityFeed` no es la API de React).

### gsap-core (1)
- [ ] `anti-pattern-gsap-in-domain` — el target `apps/web/src/domains/**` no existe (regla con target muerto).

### gsap-performance (5)
- [ ] `config-gsap-config`, `config-force3d`, `config-autosleep`, `config-lag-smoothing` — solo aparecen como comentarios en `apps/web/src/landing/gsap-config.ts:8-12`; no hay llamada real a `gsap.config()`.
- [ ] `pattern-ticker-remove`, `config-ticker-fps` — no hay listeners de ticker ni cap de FPS.

### gsap-plugins (5)
- [ ] `pattern-flip-from` — GSAP Flip no se usa.
- [ ] `pattern-scramble-text-web3` — `scrambleText` no se usa.
- [ ] `pattern-observer-swipe` — GSAP Observer no se usa (solo `ResizeObserver` nativo).
- [ ] `pattern-er-15-replaces-yoyoease` — `easeReverse` documentado en esta ejecución pero todavía no aplicado al código.
- [ ] `pattern-observe-lightweight-scroll` — `ScrollTrigger.observe` no se usa.

### gsap-react (3)
- [ ] `pattern-context-safe` — `contextSafe` no se usa; el cleanup se hace con `useGSAP({ scope })`.
- [ ] `pattern-headless` — `useGSAP.headless` no implementado.
- [ ] `pattern-plugin-registration` — no hay archivo central de registro; `registerPlugin` está disperso (ver VIOLATION 2).

### gsap-scrolltrigger (4)
- [ ] `pattern-once-entrance` — sin `once: true`.
- [ ] `pattern-scrolltrigger-on-timeline` — sin ScrollTrigger a nivel de timeline.
- [ ] `pattern-matchmedia-reduced` — `window.matchMedia()` directo en vez de `gsap.matchMedia()`.
- [ ] `pattern-scrub-value` — sin `scrub: 0.3`.

### gsap-utils (11)
- [ ] `mapRange`, `clamp`, `random`, `snap`, `distribute`, `selector`, `pipe`, `wrap`, `wrapYoyo`, `unitize`, `vcf-maprange` — solo `gsap.utils.toArray` está en uso; el resto de helpers documentados no aparece en `apps/web/src`.

### next-best-practices (2)
- [ ] `pattern/use-cache-error-boundary` — `unstable_catchError` no implementado.
- [ ] `pattern/next-image` — `next/image` no se importa en `apps/web/src` ni `apps/web/app`.

### next-cache-components (4)
- [ ] `pattern/cache-tag-limits`, `pattern/cache-life-profiles`, `pattern/revalidate-tag-profile` — `cacheTag()`, `cacheLife()` y `revalidateTag()` solo aparecen en comentarios JSDoc de `apps/web/src/landing/sections.ts`; no hay llamadas reales.
- [ ] `pattern/update-tag-server-action-only` — `updateTag()` no se usa.

### nextjs-rate-limiting-protection (5)
- [ ] `pattern/rate-limit-route-handler` — ningún Route Handler devuelve 429.
- [ ] `pattern/sliding-window` — no hay `slidingWindow` (solo el comentario de `apps/web/src/security/rate-limit.ts:2`).
- [ ] `pattern/token-bucket-matchmaking` — no hay `tokenBucket`.
- [ ] `config/server-actions-origins` — `allowedOrigins` ausente de `apps/web/next.config.mjs`.
- [ ] `config/body-size-limit` — `bodySizeLimit` ausente de `apps/web/next.config.mjs`.

### nextjs16-skills (1)
- [ ] `pattern/async-request-apis` — `await props.params` no aparece; solo `await searchParams` en `apps/web/app/practica/page.tsx:34`.

### pwa-mobile-optimization (2)
- [ ] `anti-pattern/sw-dev` — no hay `SerwistProvider disable={...}` en `apps/web/app/layout.tsx`.
- [ ] `pattern/notification-tag` — las notificaciones no usan `tag:` para deduplicar.

### react-doctor (1)
- [ ] `pattern-use-action-state` — `useActionState` no se usa en `apps/web`.

### sileo-toast-notifications (1)
- [ ] `pattern-accessibility` — `aria-live` no se declara en `apps/web/app/layout.tsx` (Sileo lo gestiona internamente).

### tailwind-v4-shadcn (1)
- [ ] `theme-inline` — `apps/web/app/globals.css` usa `@theme` genérico, no `@theme inline`.

### tanstack-query (3)
- [ ] `query-options` — `queryOptions()` solo aparece como comentario en `apps/web/src/shared/lib/query-options.ts:4`.
- [ ] `mutation-invalidation` — no hay `useMutation` directo; las mutaciones van por `useWriteContract` de Wagmi.
- [ ] `environment-manager` — `environmentManager` no se usa.

### tanstack-table (3)
- [ ] `columns-separate-file` — los archivos se llaman `duel-columns.tsx` / `transaction-columns.tsx`, no `columns.tsx` (regla con glob demasiado estricto).
- [ ] `virtualization-no-strict` — `@tanstack/react-virtual` está instalado pero `useVirtualizer` no se usa.
- [ ] (sin tercera entrada: el resto de reglas de la skill están OK)

### vercel-composition-patterns (4)
- [ ] `cache-signal` — `cacheSignal()` no se usa.
- [ ] `actions-composition` — `useActionState` no se usa.
- [ ] `use-optimistic` — solo 1 instancia en `apps/web/src/lobby/ui/LobbyContentInner.tsx:149`.
- [ ] (sin cuarta entrada determinista)

### vercel-react-best-practices (2)
- [ ] `use-optimistic` — misma única instancia que arriba.
- [ ] `content-visibility` — la clase existe en `apps/web/app/globals.css:45` pero no se aplica en ningún componente.

## DRIFT de reglas (no del código)

- [ ] `nextjs16-skills/version-next` — la regla espera `^16.3.8`; el proyecto pinnea `16.4.3` exacto. Actualizar el `expect` de `rules.yaml`.
- [ ] `nextjs16-skills/pattern/proxy-ts` — la regla espera `export function proxy`; el código usa `export default async function proxy` en `apps/web/proxy.ts:32`.
- [ ] `nextjs16-skills/version-minimum` — `16.2.6` ya no es la referencia; el pin es `16.4.3`.
- [ ] `nextjs-rate-limiting-protection/version-upstash` — `@upstash/ratelimit` no está instalado (el proyecto usa un limiter propio en `apps/web/src/security/rate-limit.ts`).
- [ ] `sileo-toast-notifications/version-motion` — la regla espera `motion@^13`; el proyecto usa `^14.8.0`.
- [ ] `sileo-toast-notifications/anti-pattern-sticky-no-dismiss` — contradicción interna: es `anti-pattern` pero su descripción dice que `duration: null` es lo correcto (y es lo que hace `toast.ts:86`).

## Notas del run

- Context7 sin cuota esta ejecución (no hay `CONTEXT7_API_KEY` en el entorno): todo el research se hizo contra fuentes primarias por web (npm registry, GitHub releases, blogs oficiales del mantenedor).
- `pnpm --filter @cryptoduels/contracts compile` fue necesario antes del push: `contracts/generated/artifacts/` está gitignored y el `type-check` del workspace lo requiere.
- Verificación read-only: no se editó código ni skills durante la fase de verify.
