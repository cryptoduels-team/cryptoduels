# Verify-skills — Grupo frontend (2026-10-12)

Run: automatizacion `[A] Skills — frontend` (deep refresh semanal), PR #1469, rama `cryptoduels-team/auto-a-skills-frontend-run-5-20261012T2210`.
Metodo: 4 sub-agentes verify-skills inline (`--no-agents`), read-only, sobre las 23 skills del grupo.
Falsos positivos descartados: `revalidateTag` en JSDoc de `apps/web/src/landing/sections.ts:32` (documentacion, no codigo) NO es violation.

## Tabla consolidada

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| agentation | 3 | 0 | 0 | 1 | 0 | 75% | Parcial |
| agentation-self-driving | 3 | 0 | 0 | 0 | 0 | 100% | Completo |
| core-web-vitals | 7 | 0 | 2 | 0 | 0 | 78% | Parcial |
| gsap-core | 13 | 0 | 1 | 0 | 0 | 93% | Completo |
| gsap-performance | 6 | 0 | 5 | 0 | 0 | 55% | Parcial |
| gsap-plugins | 9 | 0 | 5 | 0 | 0 | 64% | Parcial |
| gsap-react | 12 | 0 | 2 | 0 | 0 | 86% | OK |
| gsap-scrolltrigger | 15 | 0 | 2 | 0 | 0 | 88% | OK |
| gsap-utils | 12 | 0 | 10 | 0 | 0 | 55% | Pre-impl |
| next-best-practices | 11 | 0 | 2 | 0 | 0 | 85% | OK |
| next-cache-components | 6 | 0 | 8 | 0 | 0 | 43% | Pre-impl |
| next-upgrade | 13 | 0 | 1 | 0 | 0 | 93% | OK |
| nextjs-rate-limiting-protection | 3 | 0 | 6 | 0 | 0 | 33% | Pre-impl |
| nextjs16-skills | 5 | 0 | 1 | 0 | 0 | 83% | Parcial |
| pwa-mobile-optimization | 5 | 0 | 3 | 1 | 0 | 62% | Parcial |
| react-doctor | 5 | 0 | 3 | 2 | 7 | 42% | Parcial |
| shadcn-ui | 1 | 0 | 1 | 0 | 0 | 50% | Parcial |
| sileo-toast-notifications | 7 | 1 | 1 | 0 | 0 | 88% | Violation |
| tailwind-v4-shadcn | 12 | 0 | 0 | 0 | 0 | 100% | OK |
| tanstack-query | 8 | 0 | 4 | 0 | 0 | 67% | Parcial |
| tanstack-table | 13 | 0 | 0 | 0 | 0 | 100% | OK |
| vercel-composition-patterns | 5 | 1 | 4 | 0 | 0 | 42% | Violation |
| vercel-react-best-practices | 15 | 0 | 1 | 0 | 0 | 94% | OK |

## VIOLATION (2 confirmadas)

- [ ] `sileo-toast-notifications/pattern-direct-import` (severidad: error) — `apps/web/src/shared/lib/toast.ts:12` importa `sileo` directamente fuera del wrapper `notify`. La skill exige "solo notify". Decidir: renomear/fusionar toast.ts en el wrapper oficial o ampliar la excepcion de la regla.
- [ ] `vercel-composition-patterns/anti-pattern-manual-memo` — `apps/web/src/landing/LiveActivityFeed.tsx:124` usa `useCallback` sin la excepcion justificada (addEventListener) que contempla la regla; React Compiler hace manual memo redundantes. Eliminar el useCallback o justificarlo en el rules.yaml.

## Drift (4)

- [ ] `pwa-mobile-optimization`: skill cita Serwist 9.5.13 (npm latest, intencional de este refresh) vs pin `^9.5.12` en `apps/web/package.json:32` — drift de DEPENDENCIA documentado, bump es decision humana.
- [ ] `react-doctor`: frontmatter `1.0.0-cryptoduels.15` vs referencia interna `.14` en SKILL.md ~linea 140 — inconsistencia introducida por el updater de este run; corregir el texto interno a `.15` en proximo refresh.
- [ ] `nextjs16-skills` regla version-node espera `20.9+` pero `package.json:6` fijara Node `24.x` — regla desactualizada (Next 16 corre en 24; repo migr6 a Node 24 en `2dcec7a6`).
- [ ] `agentation`: skill cita 3.1.2 latest vs `^3.0.1`/lock 3.0.2 en `apps/web/package.json` — drift de dependencia conocido (docs del refresh).

## NOT_IMPL confirmados (informativos, por skill)

- [ ] core-web-vitals `pattern/preload-lcp`: sin `<link rel=preload>` en `apps/web/app/**` prod.
- [ ] core-web-vitals `config/partial-prefetching`: clave `partialPrefetching` ausente en `next.config.mjs`.
- [ ] gsap-core `pattern/context-safe`: handlers dentro de useGSAP sin `contextSafe` explicito (HeroReveal.tsx:94-165).
- [ ] gsap-performance (5): sin `gsap.config` (force3D/autoSleep/lagSmoothing), sin `ticker.remove`, sin `ticker.fps` en prod.
- [ ] gsap-plugins (5): sin uso de Flip, ScrambleText, Observer, easeReverse, ScrollTrigger.observe en prod.
- [ ] gsap-react `pattern-headless-mode`: `useGSAP.headless()` no usado.
- [ ] gsap-scrolltrigger `pattern-once-entrance`: ScrollReveal.tsx:49,67,86 y StatsCounter.tsx:40 sin `once: true`.
- [ ] gsap-scrolltrigger `pattern-matchmedia-reduced`: HeroReveal.tsx:96 usa `window.matchMedia()` en vez de `gsap.matchMedia()`.
- [ ] gsap-utils (10): mapRange/clamp/snap/pipe/random/wrap/selector y VRF-seed→mapRange sin uso real en prod.
- [ ] next-best-practices `unstable_catchError` y `next/image`: sin uso (landing con SVG/inline icons; prefetch `['wallet','balance']` en wallet/page.tsx:17 es caso esperado).
- [ ] next-cache-components (8): `cacheTag()`/`cacheLife()`/`updateTag()`/`revalidateTag()` sin uso; sections.ts define `LANDING_CACHE_TAG`/`LANDING_REVALIDATE_TAG` pero ninguna seccion landing usa `'use cache'` — gap real de PPR/Cache Components.
- [ ] next-upgrade (1): sin hallazgo mayor; cobertura OK.
- [ ] nextjs-rate-limiting-protection (6): `@upstash/ratelimit` no es dependency; `rate-limit.ts` es in-memory propio; ningun route.ts devuelve 429; `slidingWindow`/`tokenBucket`/`Retry-After` solo en tests (rate-limit.test.ts:23,81). Coverage 33%.
- [ ] nextjs16-skills (1): regla-node desactualizada (ver Drift).
- [ ] pwa-mobile-optimization (3): `/offline` no existe (marcado N/A en rules.yaml); `manifest.ts:13` `icons: []` vs docs de icons 192+512; regla SW-disable apunta a `src/sw.ts` pero el disable vive en `layout.tsx:158` (SerwistProvider) — target de regla erroneo, corregir rules.yaml proximo refresh.
- [ ] react-doctor (3/7 unk): patterns useId/useEffectEvent/useOptimistic/useActionState sin uso en apps/web.
- [ ] shadcn-ui `icon-library`: `@phosphor-icons/react` sin matches en grep explorado — revisar cobertura del grep antes de afirmar; la dependencia existe en package.json.
- [ ] tanstack-query (4): `queryOptions()` nunca llamado (comentario en query-options.ts:4); `queryKeys` factory solo usado para invalidation (WebSocketProvider.tsx:212); `environmentManager` ausente; `cacheSignal` sin uso.
- [ ] vercel-composition-patterns (4): cacheSignal/useActionState sin uso; useEffectEvent SI implementado correctamente en ws/hooks/useWebSocket.ts:129,367 (skill alineada).
- [ ] vercel-react-best-practices (1): sin hallazgo material.

## Estado general de claims frescos vs repo

- Pins verificados: `gsap ^3.15.0`, `@gsap/react ^2.1.2`, `next ^16.3.8`, `react 19.3.0`, `tailwindcss 4.2.4` (pinned exacto), `reactCompiler: true` (next.config.mjs:12), `proxy.ts` presente, `turbopack` top-level, sileo `^0.1.5` — todos consistentes con las skills refrescadas.
- Ningun claim [verified] del refresh contradice el codigo actual, salvo las 2 VIOLATION y 4 Drift arriba.

## Pendientes para el humano

- [ ] Bumps de dependencia candidatos: next 16.4.0, Serwist 9.5.13, agentation 3.1.2, react-doctor tool 0.9.17 (via `pnpm` — nunca a mano).
- [ ] Resolver las 2 VIOLATION (sileo direct-import, useCallback manual-memo).
- [ ] Corregir en proximo refresh: react-doctor .15/.14 interno, target SW-disable en rules.yaml, regla node 20.9→24 en nextjs16-skills.
- [ ] Issue #1470: group-orphan preexistente en groups.yaml (bloquea el job Skills Layer de CI en main).
