# Verify-skills — Grupo frontend (2026-11-10)

Run: `update-skills --deep --group frontend` en la rama
`cryptoduels-team/auto-a-skills-frontend-run-12-20261110T1323`, PR #1657.

Método: 4 sub-agentes read-only, uno por porción de las 23 skills del grupo, ejecutando
`verify-skills` inline (`--no-agents`) contra el código real de `apps/web`.
Cada regla se contrastó con `rg`/`git grep`/`codegraph`; los falsos positivos se descartaron
con su motivo.

## Resumen consolidado

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|---|---|---|---|---|---|---|---|
| agentation | 4 | 0 | 0 | 0 | 0 | 100% | Completo |
| agentation-self-driving | 3 | 0 | 0 | 0 | 0 | 100% | Completo |
| core-web-vitals | 8 | 0 | 4 | 0 | 0 | 67% | Parcial |
| gsap-core | 15 | 0 | 1 | 0 | 0 | 94% | Completo |
| gsap-performance | 13 | 0 | 5 | 0 | 0 | 72% | Parcial |
| gsap-plugins | 13 | 0 | 4 | 0 | 0 | 76% | Completo |
| gsap-react | 12 | 0 | 2 | 0 | 0 | 86% | Completo |
| gsap-scrolltrigger | 12 | 0 | 3 | 2 | 0 | 71% | Parcial |
| gsap-utils | 4 | 0 | 9 | 0 | 0 | 31% | Parcial |
| next-best-practices | 10 | 0 | 2 | 0 | 0 | 83% | Completo |
| next-cache-components | 9 | 0 | 3 | 0 | 0 | 75% | Parcial |
| next-upgrade | 13 | 0 | 0 | 2 | 0 | 87% | Completo |
| nextjs-rate-limiting-protection | 6 | 0 | 4 | 0 | 0 | 60% | Parcial |
| nextjs16-skills | 5 | 0 | 4 | 1 | 0 | 50% | Parcial |
| pwa-mobile-optimization | 6 | 0 | 2 | 0 | 0 | 75% | Parcial |
| react-doctor | 12 | 1 | 1 | 0 | 0 | 92% | Violation |
| shadcn-ui | 2 | 0 | 0 | 0 | 0 | 100% | Completo |
| sileo-toast-notifications | 5 | 0 | 6 | 1 | 0 | 42% | Parcial |
| tailwind-v4-shadcn | 11 | 0 | 0 | 0 | 0 | 100% | Completo |
| tanstack-query | 8 | 0 | 3 | 0 | 0 | 73% | Parcial |
| tanstack-table | 13 | 0 | 0 | 0 | 0 | 100% | Completo |
| vercel-composition-patterns | 13 | 1 | 3 | 0 | 0 | 76% | Violation |
| vercel-react-best-practices | 15 | 1 | 1 | 0 | 0 | 88% | Violation |
| **TOTAL (23 skills)** | **212** | **3** | **99** | **6** | **0** | **66%** | 3 violaciones |

## Violations (código contradice la regla)

Cinco `useCallback` en `apps/web/src/duel-intent/` con React Compiler activo. No están en la
excepción legítima (`addEventListener`/`removeEventListener`): son wrappers de handlers async.

- [ ] `vercel-composition-patterns` / `anti-pattern-manual-memo` — `apps/web/src/duel-intent/useCancelIntent.ts:3,44` (`cancel`)
- [ ] `vercel-composition-patterns` / `anti-pattern-manual-memo` — `apps/web/src/duel-intent/useJoinIntent.ts:3,111` (`join`)
- [ ] `vercel-composition-patterns` / `anti-pattern-manual-memo` — `apps/web/src/duel-intent/useJoinIntent.ts:3,227` (`reset`)
- [ ] `vercel-composition-patterns` / `anti-pattern-manual-memo` — `apps/web/src/duel-intent/useCreateDuelIntent.ts:3,111` (`create`)
- [ ] `vercel-composition-patterns` / `anti-pattern-manual-memo` — `apps/web/src/duel-intent/useCreateDuelIntent.ts:3,195` (`reset`)
- [ ] `react-doctor` / `anti-pattern/use-callback` — mismas 5 instancias
- [ ] `vercel-react-best-practices` / `anti-pattern-use-memo` — mismas 5 instancias

Severidad: **error**. Fuera del alcance de este PR (solo skills); requiere un PR de código aparte.

## Drift (la skill y el código divergen)

- [ ] `next-upgrade` / `version-minimum` — expect `next@>=16.4.5`, `package.json` tiene `16.4.3`
- [ ] `next-upgrade` / `anti-pattern/biome-eslint-codemod` — la regla asume Biome como linter; el repo usa `eslint.config.mjs` con `eslint-config-next`
- [ ] `gsap-scrolltrigger` / `anti-pattern-pinned-element` — `expect: "scrollTrigger"` es demasiado genérico: coincide con todo uso legítimo
- [ ] `gsap-scrolltrigger` / `anti-pattern-hardcode-pixels` — mismo problema de `expect` genérico
- [ ] `nextjs16-skills` / `config/content-security-policy` — la regla espera la CSP en `next.config.mjs`; el repo la define en `proxy.ts`
- [ ] `sileo-toast-notifications` / `version motion` — la regla dice `motion@^13`; el repo está en `14.8.0`

## NOT_IMPL (documentado, no implementado)

Patrones pre-implementación o gaps reales; ninguno bloquea.

- [ ] `core-web-vitals`: `preload-lcp`, `image-sizes`, `web-vitals-component`, `activity-hidden`
- [ ] `gsap-core`: `contextSafe`
- [ ] `gsap-performance`: `gsap.config()`, `force3D`, `autoSleep`, `quickTo` (exportada sin consumidores), `lagSmoothing`
- [ ] `gsap-plugins`: 4 patrones de plugin sin uso (SplitText, MorphSVG, DrawSVG, Flip)
- [ ] `gsap-react`: `contextSafe`, `useGSAP.headless`
- [ ] `gsap-scrolltrigger`: `once: true`, `gsap.matchMedia()` para `prefers-reduced-motion`, `scrub`
- [ ] `gsap-utils`: 9 utilidades sin uso (`mapRange`, `clamp`, `random`, `distribute`, `selector`, `pipe`, `wrap`, `wrapYoyo`, VRF seed)
- [ ] `next-best-practices`: `unstable_catchError`, `next/image`
- [ ] `next-cache-components`: `cacheTag`, `cacheLife`, `updateTag`
- [ ] `nextjs-rate-limiting-protection`: `tokenBucket`, `serverActions.allowedOrigins`, `serverActions.bodySizeLimit`, limiter in-memory (excepción documentada)
- [ ] `nextjs16-skills`: `export function proxy` (el repo usa `export default async function proxy`), `ssr: false` (solo en Client Components), `await props.params`
- [ ] `pwa-mobile-optimization`: `userScalable`/`maximumScale` en viewport, disable del SW en dev (vive en `next.config.mjs`)
- [ ] `react-doctor`: `useActionState`
- [ ] `sileo-toast-notifications`: Toaster en `(interactive)/layout.tsx` en vez de `app/layout.tsx`, `aria-live` en layout, dismiss al reconectar el WS, regla de acción irreversible (requiere `llm-eval`)
- [ ] `tanstack-query`: `queryOptions()`, invalidación por `useMutation`, `environmentManager.isServer()`
- [ ] `vercel-composition-patterns`: `useEffectEvent`, `cacheSignal`, `useActionState`
- [ ] `vercel-react-best-practices`: `content-visibility` solo en CSS, no aplicado en JSX

## Falsos positivos descartados

- [ ] `tailwind-v4-shadcn` / `hardcoded-colors`: `bg-[var(--...)]` son variables CSS, no hex
- [ ] `tailwind-v4-shadcn` / `apply-layer-base`: `globals.css:299` es `:focus-visible` global, no `@layer`
- [ ] `tanstack-table` / `no-rowcount`: `manualPagination: true` va acompañado de `rowCount`
- [ ] `nextjs16-skills` / `middleware`: menciones en `proxy.ts` son comentarios históricos
- [ ] `pwa-mobile-optimization` / `sw-dev disable`: los `disable` de `layout.tsx` son de linters
- [ ] `sileo-toast-notifications` / `sticky-no-dismiss`: `duration: null` es el uso correcto para WS caído

## Conclusión

Ninguna de las 3 violaciones proviene de este PR (que solo toca `.pi/skills/`): son deuda de código
preexistente que `verify-skills` destapó. Los 6 drifts son defectos de las reglas de las skills
(`expect` demasiado genérico o ruta obsoleta del proyecto) y se corrigen en el próximo refresh.
