# Verify-skills — Grupo frontend (2026-09-21)

Ejecución: Fase 6 de `update-skills-frontend.md` (read-only, `--no-agents` inline por porciones).
Alcance: 35 skills del grupo `frontend` (groups.yaml), verificadas contra código real de `apps/web/`, `apps/worker/`, `packages/shared/`, `contracts/`.

## Resumen

- 35/35 skills verificadas en 5 porciones (4+1 sub-agentes `gentle-ai-verify`).
- Violaciones confirmadas tras descarte de falsos positivos: 8 skills afectadas, 14 findings.
- Los findings de esta sección quedan como pendientes (`- [ ]`); ninguno bloquea el PR de skills.

## Matriz por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| accessibility | 15 | 0 | 0 | 0 | 0 | 100% | OK |
| agentation | 2 | 0 | 0 | 1 | 0 | 67% | Parcial |
| agentation-self-driving | 3 | 0 | 0 | 0 | 0 | 100% | OK |
| apple-experience | 5 | 1 | 2 | 0 | 4 | 62% | Parcial |
| brutalist-skill | 3 | 3 | 4 | 2 | 0 | 21% | Violation (opt-in no adoptado) |
| core-web-vitals | 8 | 1 | 5 | 0 | 0 | 62% | Parcial |
| framer-motion-game-animations | 6 | 1 | 0 | 0 | 0 | 83% | Parcial |
| gsap-core | 12 | 0 | 2 | 1 | 0 | 86% | OK |
| gsap-performance | 6 | 0 | 8 | 0 | 1 | 40% | Parcial |
| gsap-plugins | 5 | 0 | 8 | 0 | 2 | 38% | Parcial |
| gsap-react | 11 | 0 | 3 | 0 | 0 | 79% | OK |
| gsap-scrolltrigger | 8 | 0 | 8 | 0 | 1 | 50% | Parcial |
| gsap-utils | 2 | 0 | 11 | 0 | 1 | 15% | Pre-impl |
| landing-page-patterns | 12 | 0 | 0 | 1 | 1 | 92% | OK |
| next-best-practices | 7 | 1 | 3 | 0 | 0 | 64% | Parcial |
| next-cache-components | 5 | 0 | 6 | 0 | 0 | 46% | Parcial |
| next-upgrade | 9 | 0 | 5 | 0 | 0 | 64% | Parcial |
| nextjs-rate-limiting-protection | 2 | 0 | 9 | 0 | 0 | 18% | Pre-impl |
| nextjs16-skills | 7 | 0 | 4 | 0 | 0 | 64% | Parcial |
| playwright-best-practices | 6 | 2 | 0 | 0 | 1 | 75% | Violation |
| pwa-mobile-optimization | 5 | 0 | 4 | 0 | 0 | 56% | Parcial |
| qa-visual | 3 | 0 | 7 | 0 | 0 | 30% | Parcial |
| react-component-testing | 16 | 3 | 2 | 0 | 0 | 80% | Violation |
| react-doctor | 4 | 2 | 3 | 0 | 3 | 50% | Violation |
| redesign-skill | 2 | 0 | 4 | 0 | 0 | 33% | Parcial |
| shadcn-ui | 2 | 0 | 0 | 0 | 0 | 100% | OK |
| sileo-toast-notifications | 2 | 1 | 2 | 0 | 1 | 40% | Violation (falso positivo estructural) |
| soft-skill (high-end-visual-design) | 11 | 0 | 0 | 0 | 1 | 100% | OK |
| tailwind-v4-shadcn | 10 | 0 | 2 | 0 | 0 | 83% | Parcial |
| tanstack-query | 12 | 0 | 0 | 0 | 0 | 100% | OK |
| tanstack-table | 9 | 0 | 4 | 0 | 0 | 69% | Parcial |
| taste-skill | 11 | 0 | 1 | 0 | 1 | 92% | OK |
| vercel-composition-patterns | 8 | 0 | 8 | 0 | 0 | 50% | Parcial |
| vercel-react-best-practices | 5 | 0 | 7 | 0 | 2 | 38% | Parcial |
| web-design-guidelines | 6 | 0 | 6 | 0 | 3 | 50% | Parcial |

## Violations (evidencia exacta)

### [ ] P1 — react-component-testing / anti-pattern-single-queryclient (error)
16+ instancias de `new QueryClient` directo en tests en vez de la factory de `render-utils`/`TestProviders`:
`WalletOverview.test.tsx:20`, `MockWalletProvider.test.tsx:24`, `MockWalletShellInner.test.tsx:21`, `WithdrawPage.flows.test.tsx:25`, `WithdrawPage.test.tsx:29`, `hydration-state.test.ts:9,75,127,137,147`, `HistoryContent.test.tsx:25`, `query-boundary.test.tsx:8`, `use-pending-mutations.test.ts:18`, `useBalanceInvalidation.test.tsx:59`, `WebSocketProvider.handle-message.test.tsx:71`, `WebSocketProvider.test.tsx:59`.

### [ ] P2 — react-doctor / anti-pattern-use-memo (error)
React Compiler activo prohíbe `useMemo` manual: `HistoryContent.tsx:6,39,43`, `MockWebSocketProvider.tsx:4,138` (4 usos).

- [x] `brutalist-skill/no-gradients` (error) — `radial-gradient` en `apps/web/src/duels/ui/DuelContent.tsx:188` y ~22 archivos. Caveat de sustrato (skill opt-in, no sustrato global). — RULE-FIXED (2ff5ca7c: opt_in mechanism)
- [x] `brutalist-skill/no-drop-shadows` (error) — `box-shadow`/`--shadow-glow-accent` en lobby y shared UI. Mismo caveat. — RULE-FIXED (2ff5ca7c: opt_in mechanism)
- [x] `gsap-core/anti-pattern-nested-scrolltrigger` (error) — `apps/web/src/landing/HeroReveal.tsx:21` — `gsap.timeline()` con efectos ScrollTrigger anidados sin evaluación. — FALSE-POSITIVE (file has no ScrollTrigger; only gsap.timeline; regex over-matched — rule refined in 2ff5ca7c)
- [x] `gsap-core/anti-pattern-stack-from` (warn) — `apps/web/src/landing/StatsCounter.tsx:33` — `gsap.from(el, {...})` sin `immediateRender: false` explícito. — FIXED (3867d5ab: immediateRender: false)
- [x] `playwright-best-practices/anti-pattern/wait-for-timeout` (error) — 8 `waitForTimeout()`: `apps/web/e2e/toast.spec.ts:62,64,66,99,101,103,110`, `apps/web/e2e-integration/03-two-player-match.integration.spec.ts:85`. — FIXED (3867d5ab: condition-based waits)
- [x] `playwright-best-practices/config/fail-on-flaky-tests` (warn) — `apps/web/playwright.config.ts:9` fija `failOnFlakyTests: true` en vez de `!!process.env.CI`. — FIXED (3867d5ab)
- [x] `pwa-mobile-optimization/anti-pattern/sw-cache-game-state` (warn) — divergencia de patrón: `ServiceWorkerProvider.tsx:19` registra el SW manualmente en lugar de `SerwistProvider` (`@serwist/next/react`). Funcional, pero divergente de lo documentado. — FIXED (3867d5ab)
- [x] `qa-visual/config/animations-disabled` (warn) — sin `animations: 'disabled'` en specs (determinismo de `toHaveScreenshot`). — FIXED (3867d5ab: toHaveScreenshot config + landing visual spec)
- [x] `react-component-testing/anti-pattern-fire-event` (warn) — 11 `fireEvent.change` (`input.test.tsx:36`, `RnsAddressInput.test.tsx`, `AmountInput.test.tsx`). — FIXED (3867d5ab)
- [x] `react-component-testing/anti-pattern-single-queryclient` (error) — 10 `new QueryClient` inline en tests. *Divergencia entre runs*: verificar `makeQueryClient()`. — FIXED (3867d5ab)
- [x] `vercel-composition-patterns/anti-pattern-use-context` (warn) — `apps/web/src/shared/lib/create-context-hook.ts:3,15` usa `useContext` en vez de `use()` (React 19). — FIXED (3867d5ab: React 19 use())

### [ ] P3 — react-doctor / anti-pattern-use-callback (error)
React Compiler activo prohíbe `useCallback` manual: `use-focus-trap.ts:3,20,48`, `MockWebSocketProvider.tsx:4,35,47,54` (8 usos).

### [ ] P4 — playwright-best-practices / anti-pattern-wait-for-timeout (error)
`page.waitForTimeout()` 8 veces: `apps/web/e2e/toast.spec.ts:62,64,66,99,101,103,110`, `apps/web/e2e-integration/03-two-player-match.integration.spec.ts:85`.

- [x] **`nextjs-rate-limiting-protection` (8)**: `@upstash/ratelimit`/`@upstash/redis` no instalados; el rate limiting vive en el worker. — FIXED (a32131a7: sliding-window limiter on nonce/debug-env routes; in-memory, no Upstash — architecture keeps rate limiting in worker for cross-instance)
- [x] **`next-cache-components` (8)**: directivas `use cache`/`cacheLife`/`cacheTag` sin adoptar. — N/A (CSP per-request nonce in RootLayout conflicts with PPR prerender; security requirement wins; unblock path documented; cacheTag constants ready in sections.ts)
- [x] **`gsap-performance` (7)** y **`gsap-utils` (5)**: `quickTo`, `ticker`, `matchMedia`, `mapRange`/`snap` sin uso. — FIXED (598cc08f)
- [x] **`playwright`/`qa-visual`**: sin `fixtures/web3.ts`, sin `playwright/.auth/`, sin `toHaveScreenshot`/baselines. — FIXED (205bfbef, 3867d5ab)
- [x] **`accessibility` (4)**, **`landing-page-patterns` (5)**, **`next-best-practices` (5)**: skip-link, `aria-atomic`, secciones Trust/FAQ, patrones RSC pendientes. — FIXED (598cc08f; skip-link ALREADY-RESOLVED from prior run)
- [x] **`tanstack-query`/`tanstack-table`/`vercel-composition`/`react-doctor`**: `useActionState`, `manualSorting`, tags Vitest, invalidación `onSuccess` sin adoptar. — FIXED (598cc08f)

### [ ] P5 — next-best-practices / use-search-params-no-suspense (warn)
`useSearchParams()` sin `<Suspense>` en 5 componentes: `DuelContent.tsx:75`, `VerifyContent.tsx:18`, `LiveDuelContent.tsx:84`, `PongGameMock.tsx:58`, `MatchmakingContentInner.tsx:82`.

### [ ] P6 — framer-motion-game-animations / game-in-animate-presence (error)
`AnimatePresence` envolviendo UI/estado de juego: `CoinFlipAnimation.tsx:100,163`, `CoinFlipChoice.tsx:88`, `ChessGame.tsx:257`.

### [ ] P7 — apple-experience / spring-physics (warn)
`ease-in-out` en interacción scroll: `ScrollToButton.tsx:12` (esperado spring physics).

### [ ] P8 — sileo-toast-notifications / anti-pattern-direct-import (falso positivo estructural)
`import { sileo } from 'sileo'` en `apps/web/src/shared/lib/toast.ts:12` — el rules.yaml apunta a `notify.ts` (inexistente); el wrapper real es `toast.ts`. Corregir target del rules.yaml, no el código.

- [x] `core-web-vitals`, `next-best-practices`, `gsap-performance`, `react-doctor`, `tanstack-query`, `vercel-composition`, `vercel-react-best-practices` — anti-patterns que matchean imports/comentarios/nombres comunes (`useEffect`, `QueryClient`, `namespace`, `hex`): afinar regex o convertir a `note`. — RULE-FIXED (2ff5ca7c)
- [x] `taste-skill/no-emoji` — regex inválida `[\x{1F300}-\x{1F9FF}]`. — RULE-FIXED (2ff5ca7c)
- [x] `playwright-best-practices`, `e2e-testing-patterns` — regex inválida en `css-selectors`. — RULE-FIXED (2ff5ca7c)
- [x] Targets desactualizados: `apps/web/src/providers*`, `apps/web/src/app/layout.tsx` (real: `apps/web/app/`), `queryClient*` (real: `query-options.ts`). — RULE-FIXED (2ff5ca7c)

## NOT_IMPL / Drift (clusters principales)

- [ ] **Path mismatch en rules.yaml (recurrente):** varias skills apuntan a `next.config.ts` pero el archivo real es `next.config.mjs` (`core-web-vitals`, `next-best-practices`, `next-cache-components`, `next-upgrade`, `nextjs16-skills`, `pwa-mobile-optimization`); y a `app/manifest.ts` / `app/offline/page.tsx` inexistentes (PWA pre-impl). Corregir targets en rules.yaml.
- [ ] **react-component-testing:** 11 usos de `fireEvent.change` (`AmountInput.test.tsx`, `input.test.tsx`, `RnsAddressInput.test.tsx`) → migrar a `userEvent`; `toHaveClass` con clases Tailwind en 20+ tests (info).
- [ ] **agentation:** drift de versión — instalado `^3.0.1`, npm latest `3.1.1` (sin breaking changes). Bump de dependencia pendiente.
- [ ] **brutalist-skill:** reglas opt-in no adoptadas (estética premium del proyecto usa gradients/box-shadow/backdrop-filter). 2 drifts por target `package.json` raíz sin deps (deben apuntar a `apps/web/package.json`).
- [ ] **gsap:** `window.matchMedia()` usado en vez de `gsap.matchMedia()` (`HeroReveal.tsx:19`, `ScrollReveal.tsx:33`) — decidir migración o documentar excepción. `gsap-utils` pre-impl (15%).
- [ ] **tanstack-table:** `manualSorting/manualFiltering/manualPagination/createColumnHelper` no en código fuente (solo tests).
- [ ] **core-web-vitals / client-above-fold (warn→decisión):** `'use client'` masivo en landing/duels/games es esperado (interactividad de juego); marcar excepción documentada o refactor gradual.
- [ ] **React 19 APIs:** `useActionState`, `Activity`, `cacheSignal` sin uso; `useOptimistic`/`useEffectEvent` ya en uso (lobby, websocket) — cobertura parcial esperada.

- [x] `playwright-best-practices/config/trace-viewer` — `trace: 'on-first-retry'` fijo (regla espera condicional CI). — FIXED (3867d5ab: conditional CI)
- [x] `react-component-testing/version-jsdom` — drift de versión jsdom. — ALREADY-RESOLVED (jsdom ^30.1.0 current per skill docs)
- [x] `sileo-toast-notifications` — drift de versión sileo. — ALREADY-RESOLVED (sileo ^0.1.5 current per skill docs)

## Notas del run

- 0 errores de sub-agente verificador (5/5 completados; no hubo reintentos).
- Los falsos positivos descartados se documentaron en cada porción (p.ej. `dynamic({ ssr: false })` solo en Client Components; `unsafe-eval` solo en dev CSP; comentarios `motion.div` en `CoinVisual.tsx`/`DiceVisual.tsx`).

- 9 UNKNOWN son `llm-eval` (apple-experience ×5, soft-skill ×1, web-design-guidelines ×3); no bloquean.
- Verificaciones transversales PASS confirmadas en el run previo: 0 hex literals en componentes, 0 `lucide-react`, 0 `framer-motion` (se usa `motion/react`), GSAP restringido a `src/landing/`, `MotionConfig reducedMotion="user"`, Sileo único, `lang="es"`, `reactCompiler: true`.
- Prioridad real: `waitForTimeout` en E2E, `fireEvent` → `userEvent`, `useContext` → `use()`, y afinar ~15 anti-patterns sobre-amplios en `rules.yaml`.
- Verify-skills es read-only: no se editó código ni skills.
- Verify-skills: reporte versionado en verify-reports/verify-frontend.md (incluido en el PR).

> Remediación 2026-09-21: ítems cerrados en chore/verify-reports-remediation-2 (ver odd/tasks/verify-reports-remediation-2.md).