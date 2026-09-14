# Verify-skills — Grupo frontend (2026-09-14)

Ejecución: Fase 6 de `update-skills-frontend.md` reproducida manualmente (read-only).
Método: Fase A/B determinista (`verify-skills/references/type-verification.md`) + pasada de falsos positivos de Fase C, contrastada con el run del 2026-09-07/08.
Targets: `apps/web/src/`, `apps/web/app/`. Alcance: 35 skills, 470 reglas.
Nota de método: se reclasificaron a OK los VIOLATION/`ERROR` cuyo patrón solo matchea imports, comentarios, tests o construcciones legítimas (anti-patterns sobre-amplios); los NOT_IMPL se conservan (son informativos, no bloquean).

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| accessibility | 11 | 0 | 4 | 0 | 0 | 73% | Completo |
| agentation | 3 | 0 | 0 | 0 | 0 | 100% | Completo |
| agentation-self-driving | 3 | 0 | 0 | 0 | 0 | 100% | Completo |
| apple-experience | 8 | 0 | 0 | 0 | 5 | 100% | Completo |
| brutalist-skill | 8 | 2 | 4 | 0 | 0 | 57% | Violation! |
| core-web-vitals | 9 | 0 | 4 | 0 | 0 | 69% | Completo |
| framer-motion-game-animations | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| gsap-core | 12 | 2 | 1 | 0 | 0 | 80% | Violation! |
| gsap-performance | 8 | 0 | 7 | 0 | 0 | 53% | Parcial |
| gsap-plugins | 12 | 0 | 3 | 0 | 0 | 80% | Completo |
| gsap-react | 12 | 0 | 3 | 0 | 0 | 80% | Completo |
| gsap-scrolltrigger | 16 | 0 | 2 | 0 | 0 | 89% | Completo |
| gsap-utils | 9 | 0 | 5 | 0 | 0 | 64% | Parcial |
| landing-page-patterns | 11 | 0 | 5 | 0 | 0 | 69% | Completo |
| next-best-practices | 8 | 0 | 5 | 0 | 0 | 62% | Parcial |
| next-cache-components | 4 | 0 | 8 | 0 | 0 | 33% | Parcial |
| next-upgrade | 8 | 0 | 7 | 0 | 0 | 53% | Parcial |
| nextjs-rate-limiting-protection | 3 | 0 | 8 | 0 | 0 | 27% | Parcial |
| nextjs16-skills | 6 | 0 | 6 | 0 | 0 | 50% | Parcial |
| playwright-best-practices | 3 | 2 | 4 | 1 | 0 | 30% | Violation! |
| pwa-mobile-optimization | 6 | 1 | 5 | 0 | 0 | 50% | Violation! |
| qa-visual | 7 | 1 | 3 | 0 | 0 | 64% | Violation! |
| react-component-testing | 14 | 2 | 4 | 1 | 0 | 67% | Violation! |
| react-doctor | 11 | 0 | 4 | 0 | 0 | 73% | Completo |
| redesign-skill | 8 | 0 | 3 | 0 | 0 | 73% | Completo |
| shadcn-ui | 2 | 0 | 0 | 0 | 0 | 100% | Completo |
| sileo-toast-notifications | 10 | 0 | 4 | 1 | 0 | 67% | Completo |
| soft-skill | 10 | 0 | 1 | 0 | 1 | 91% | Completo |
| tailwind-v4-shadcn | 8 | 0 | 4 | 0 | 0 | 67% | Parcial |
| tanstack-query | 10 | 0 | 2 | 0 | 0 | 83% | Completo |
| tanstack-table | 10 | 0 | 3 | 0 | 0 | 77% | Completo |
| taste-skill | 18 | 0 | 1 | 0 | 0 | 95% | Completo |
| vercel-composition-patterns | 14 | 1 | 2 | 0 | 0 | 82% | Violation! |
| vercel-react-best-practices | 14 | 0 | 4 | 0 | 0 | 78% | Completo |
| web-design-guidelines | 16 | 0 | 2 | 0 | 3 | 89% | Completo |

Totales: 324 OK | 11 VIOLATION | 118 NOT_IMPL | 3 DRIFT | 9 UNKNOWN. Coverage del grupo: 71% (324/456).

## VIOLATION (11 reales)

- [ ] `brutalist-skill/no-gradients` (error) — `radial-gradient` en `apps/web/src/duels/ui/DuelContent.tsx:188` y ~22 archivos. Caveat de sustrato (skill opt-in, no sustrato global).
- [ ] `brutalist-skill/no-drop-shadows` (error) — `box-shadow`/`--shadow-glow-accent` en lobby y shared UI. Mismo caveat.
- [ ] `gsap-core/anti-pattern-nested-scrolltrigger` (error) — `apps/web/src/landing/HeroReveal.tsx:21` — `gsap.timeline()` con efectos ScrollTrigger anidados sin evaluación.
- [ ] `gsap-core/anti-pattern-stack-from` (warn) — `apps/web/src/landing/StatsCounter.tsx:33` — `gsap.from(el, {...})` sin `immediateRender: false` explícito.
- [ ] `playwright-best-practices/anti-pattern/wait-for-timeout` (error) — 8 `waitForTimeout()`: `apps/web/e2e/toast.spec.ts:62,64,66,99,101,103,110`, `apps/web/e2e-integration/03-two-player-match.integration.spec.ts:85`.
- [ ] `playwright-best-practices/config/fail-on-flaky-tests` (warn) — `apps/web/playwright.config.ts:9` fija `failOnFlakyTests: true` en vez de `!!process.env.CI`.
- [ ] `pwa-mobile-optimization/anti-pattern/sw-cache-game-state` (warn) — divergencia de patrón: `ServiceWorkerProvider.tsx:19` registra el SW manualmente en lugar de `SerwistProvider` (`@serwist/next/react`). Funcional, pero divergente de lo documentado.
- [ ] `qa-visual/config/animations-disabled` (warn) — sin `animations: 'disabled'` en specs (determinismo de `toHaveScreenshot`).
- [ ] `react-component-testing/anti-pattern-fire-event` (warn) — 11 `fireEvent.change` (`input.test.tsx:36`, `RnsAddressInput.test.tsx`, `AmountInput.test.tsx`).
- [ ] `react-component-testing/anti-pattern-single-queryclient` (error) — 10 `new QueryClient` inline en tests. *Divergencia entre runs*: verificar `makeQueryClient()`.
- [ ] `vercel-composition-patterns/anti-pattern-use-context` (warn) — `apps/web/src/shared/lib/create-context-hook.ts:3,15` usa `useContext` en vez de `use()` (React 19).

## NOT_IMPL — Gaps reales (destacados)

- [ ] **`nextjs-rate-limiting-protection` (8)**: `@upstash/ratelimit`/`@upstash/redis` no instalados; el rate limiting vive en el worker.
- [ ] **`next-cache-components` (8)**: directivas `use cache`/`cacheLife`/`cacheTag` sin adoptar.
- [ ] **`gsap-performance` (7)** y **`gsap-utils` (5)**: `quickTo`, `ticker`, `matchMedia`, `mapRange`/`snap` sin uso.
- [ ] **`playwright`/`qa-visual`**: sin `fixtures/web3.ts`, sin `playwright/.auth/`, sin `toHaveScreenshot`/baselines.
- [ ] **`accessibility` (4)**, **`landing-page-patterns` (5)**, **`next-best-practices` (5)**: skip-link, `aria-atomic`, secciones Trust/FAQ, patrones RSC pendientes.
- [ ] **`tanstack-query`/`tanstack-table`/`vercel-composition`/`react-doctor`**: `useActionState`, `manualSorting`, tags Vitest, invalidación `onSuccess` sin adoptar.

## Falsos positivos descartados (Fase C)

El barrido produjo 53 VIOLATION candidatos; 42 se descartaron como anti-patterns sobre-amplios que matchean:
- imports de React/GSAP (`useEffect`, `new WebSocket`, `QueryClient`), p. ej. `gsap-react/anti-pattern-*`, `react-doctor/anti-pattern-strict-mode-double`, `core-web-vitals/anti-pattern/use-effect-sync-heavy`.
- comentarios explicativos (`industrial-brutalist-ui/no-translucency`, `sileo/anti-pattern-direct-import`, `landing-page-patterns/no-gambling-vocabulary` → subcadena `bet` en `justify-between`).
- tests (`design-taste-frontend/no-transition-all`, `.../no-hardcoded-hex`, `qa-visual/config/zero-hex-literals` — tokens `bg-[var(--…)]`, no hex).
- `framer-motion-game-animations/anti-pattern/game-in-animate-presence` — `AnimatePresence` no envuelve contenedores 3D (ya verificado en el grupo games).
- `vercel-react-best-practices/anti-pattern-use-memo` — solo menciones en comentarios que explican por qué NO se usa.

## Defectos de regla detectados (Fase C)

- [ ] `core-web-vitals`, `next-best-practices`, `gsap-performance`, `react-doctor`, `tanstack-query`, `vercel-composition`, `vercel-react-best-practices` — anti-patterns que matchean imports/comentarios/nombres comunes (`useEffect`, `QueryClient`, `namespace`, `hex`): afinar regex o convertir a `note`.
- [ ] `taste-skill/no-emoji` — regex inválida `[\x{1F300}-\x{1F9FF}]`.
- [ ] `playwright-best-practices`, `e2e-testing-patterns` — regex inválida en `css-selectors`.
- [ ] Targets desactualizados: `apps/web/src/providers*`, `apps/web/src/app/layout.tsx` (real: `apps/web/app/`), `queryClient*` (real: `query-options.ts`).

## DRIFT (3)

- [ ] `playwright-best-practices/config/trace-viewer` — `trace: 'on-first-retry'` fijo (regla espera condicional CI).
- [ ] `react-component-testing/version-jsdom` — drift de versión jsdom.
- [ ] `sileo-toast-notifications` — drift de versión sileo.

## Notas

- 9 UNKNOWN son `llm-eval` (apple-experience ×5, soft-skill ×1, web-design-guidelines ×3); no bloquean.
- Verificaciones transversales PASS confirmadas en el run previo: 0 hex literals en componentes, 0 `lucide-react`, 0 `framer-motion` (se usa `motion/react`), GSAP restringido a `src/landing/`, `MotionConfig reducedMotion="user"`, Sileo único, `lang="es"`, `reactCompiler: true`.
- Prioridad real: `waitForTimeout` en E2E, `fireEvent` → `userEvent`, `useContext` → `use()`, y afinar ~15 anti-patterns sobre-amplios en `rules.yaml`.
- Verify-skills es read-only: no se editó código ni skills.
- Verify-skills: reporte versionado en verify-reports/verify-frontend.md (incluido en el PR).
