# Verify-skills — Grupo frontend (2026-09-07)

Verificación del contenido documentado de las 32 skills del grupo frontend contra el código real del repo (apps/web/, e2e/, configs). Ejecutada por 5 sub-agentes verify-skills (modo inline, read-only) tras el deep refresh de este run (PR #1152).

> Los números de línea son una foto de HEAD al 2026-09-07 y pueden variar tras merges posteriores.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|---|---|---|---|---|---|---|---|
| next-best-practices | 6 | 0 | 0 | 0 | 0 | 100% | Completo |
| next-cache-components | 2 | 0 | 0 | 0 | 0 | 100% | Completo |
| nextjs16-skills | 4 | 0 | 0 | 0 | 0 | 100% | Completo |
| nextjs-rate-limiting-protection | 0 | 0 | 3 | 0 | 0 | 0% | Pre-impl |
| core-web-vitals | 2 | 0 | 0 | 0 | 0 | 100% | Completo |
| pwa-mobile-optimization | 3 | 1 | 2 | 0 | 0 | 50% | Parcial |
| tailwind-v4-shadcn | 5 | 0 | 0 | 0 | 0 | 100% | Completo |
| shadcn-ui | — | 0 | 0 | 0 | 1 | — | Unk (rules.yaml sin reglas estructuradas) |
| framer-motion-game-animations | 9 | 0 | 0 | 0 | 0 | 100% | Completo |
| sileo-toast-notifications | 9 | 0 | 2 | 0 | 0 | 82% | OK (1 FP descartado) |
| tanstack-query | 5 | 0 | 3 | 0 | 0 | 62% | Parcial |
| tanstack-table | 6 | 0 | 2 | 0 | 0 | 75% | Parcial |
| vercel-react-best-practices | 10 | 0 | 5 | 0 | 0 | 67% | OK (1 FP descartado) |
| vercel-composition-patterns | 9 | 1 | 3 | 0 | 0 | 75% | Violation (warn) |
| react-component-testing | 13 | 1 | 1 | 0 | 0 | 87% | Violation (warn) |
| react-doctor | 6 | 0 | 4 | 0 | 0 | 60% | OK (1 FP descartado) |
| playwright-best-practices | 4 | 2 | 2 | 0 | 0 | 57% | Violation |
| qa-visual | 1 | 2 | 4 | 0 | 0 | 14% | Violation (warn) / Pre-impl visual regression |
| gsap-core | 8 | 2 | 2 | 0 | 0 | 80% | Violation (warn/error) |
| gsap-react | 5 | 0 | 4 | 0 | 0 | 56% | Parcial |
| gsap-scrolltrigger | 5 | 0 | 1 | 0 | 0 | 83% | Completo |
| gsap-plugins | 2 | 0 | 1 | 0 | 0 | 67% | Parcial |
| gsap-performance | 3 | 0 | 1 | 0 | 0 | 75% | Parcial |
| gsap-utils | 2 | 0 | 1 | 0 | 0 | 67% | Parcial |
| accessibility | 7 | 0 | 1 | 0 | 0 | 88% | Completo |
| landing-page-patterns | 5 | 0 | 1 | 0 | 0 | 83% | Completo |
| web-design-guidelines | 16 | 0 | 1 | 0 | 0 | 100% | Completo |
| apple-experience-design (alias → apple-experience) | 7 | 0 | 1 | 0 | 0 | 88% | Parcial |
| high-end-visual-design (alias → soft-skill) | 8 | 0 | 1 | 0 | 0 | 89% | Parcial |
| industrial-brutalist-ui (alias → brutalist-skill) | 3 | 0 | 2 | 0 | 0 | 60% | Parcial (pre-impl admin) |
| redesign-existing-projects (alias → redesign-skill) | 8 | 0 | 0 | 0 | 0 | 100% | Completo |
| design-taste-frontend (alias → taste-skill) | 9 | 0 | 0 | 0 | 0 | 100% | Completo |

## VIOLATION (con evidencia)

- [ ] **pwa-mobile-optimization — warn**: la skill documenta `SerwistProvider` de `@serwist/next/react`, pero el proyecto registra el SW manualmente (`apps/web/app/layout.tsx:14` importa `ServiceWorkerProvider`; `apps/web/src/shared/providers/ServiceWorkerProvider.tsx:20` usa `navigator.serviceWorker.register('/sw.js')`). El SW funciona — es una divergencia de patrón, no funcional.
- [ ] **react-component-testing — warn**: `fireEvent.change` en 11 instancias (`apps/web/src/shared/ui/input.test.tsx:36`, `apps/web/src/wallet/ui/RnsAddressInput.test.tsx:21,29,38`, `apps/web/src/wallet/ui/AmountInput.test.tsx:63,73,83,93,103,158,170`) — preferir `userEvent`. Existe por compatibilidad con el mock de framer-motion.
- [ ] **playwright-best-practices — error**: `waitForTimeout` como sincronización en 8 instancias (`apps/web/e2e/toast.spec.ts:62,64,66,99,101,103,110`, `apps/web/e2e-integration/03-two-player-match.integration.spec.ts:85`) — anti-pattern documentado por la propia skill.
- [ ] **playwright-best-practices — warn**: `apps/web/playwright.config.ts:9` — `failOnFlakyTests: true` hardcoded en vez de `!!process.env.CI` como espera la regla config/fail-on-flaky.
- [ ] **qa-visual — warn**: `animations: 'disabled'` no está configurado en ningún spec (requisito de toHaveScreenshot para determinismo).
- [ ] **qa-visual — warn**: `update-snapshots` no aparece en `.github/workflows/*.yml` — baselines de visual regression no gestionadas en CI.
- [ ] **gsap-core — error**: `apps/web/src/landing/HeroReveal.tsx:21` — `gsap.timeline()` con ScrollTrigger effects, potencial nesting anidado sin evaluación.
- [ ] **gsap-core — warn**: `apps/web/src/landing/StatsCounter.tsx:33` — `gsap.from(el, {...})` sin `immediateRender: false` explícito.
- [ ] **vercel-composition-patterns — warn**: `apps/web/src/shared/lib/create-context-hook.ts:3,15` — usa `useContext` en vez de `use()` (React 19); migración pendiente en utility genérico.

## NOT_IMPL (verificado contra código real)

- [ ] **nextjs-rate-limiting-protection**: `@upstash/ratelimit` y `@upstash/redis` no instalados (`apps/web/package.json`); `rate-limits.ts` no existe. Skill pre-implementación — el rate limiting live está en el worker, no en web.
- [ ] **pwa-mobile-optimization**: `app/manifest.ts` no existe (no hay PWA manifest aún); Configurator Mode (`serwist.config.js`) no existe — se usa Legacy Mode en `next.config.mjs:39-44`.
- [ ] **sileo-toast-notifications**: patrón `sileo.promise` sin uso (flujos async usan `toast()` directo desde `apps/web/src/shared/lib/toast.ts`); `aria-live` lo maneja Sileo internamente, sin markup explícito.
- [ ] **tanstack-query**: invalidación post-mutación usa `queryClient.invalidateQueries` directo (`apps/web/src/wallet/hooks/useDepositFlow.ts:142-148`, `useWithdrawFlow.ts:78-82`) en vez del patrón `onSuccess` documentado — patrón válido pero divergente.
- [ ] **tanstack-table**: `manualSorting` / `manualFiltering` sin uso (ninguna tabla server-side aún).
- [ ] **vercel-composition-patterns**: `useActionState` sin uso en `src/`.
- [ ] **react-component-testing**: vitest `tags` sin uso (0 matches reales en tests).
- [ ] **react-doctor**: `useActionState` y `suppressHydrationWarning` sin uso (features React 19 no adoptadas aún).
- [ ] **gsap-core / gsap-react**: `contextSafe` sin uso en ningún archivo GSAP.
- [ ] **gsap-react**: `revertOnUpdate` y modo headless sin uso.
- [ ] **gsap-scrolltrigger**: el código usa `window.matchMedia()` en vez de `gsap.matchMedia()` — desviación documentada con comentario en `gsap-patterns.test.tsx:7` (fiabilidad en Turbopack/React 19).
- [ ] **gsap-plugins**: SplitText, Flip, ScrollSmoother sin imports — solo ScrollTrigger en uso (alcance actual de landing).
- [ ] **gsap-performance**: `gsap.config()`, `quickTo()`, `callAfterResize()`, `ticker.fps()` sin uso.
- [ ] **gsap-utils**: solo `gsap.utils.toArray` en uso (`ScrollReveal.tsx:38`, `StatsCounter.tsx:30`); mapRange/snap/distribute/pipe sin uso aún.
- [ ] **qa-visual**: visual regression con `toHaveScreenshot` sin configurar (coverage 14% — skill pre-implementación de regression suite).
- [ ] **accessibility**: sin `<video>` hero con controles de pausa (patrón WCAG 2.2.2 n/a); `aria-atomic` aplicado inconsistentemente (solo `ResolvingState.tsx:38`).
- [ ] **landing-page-patterns**: sección Trust/Fairness (VRF, 0% house edge), sección FAQ y `generateViewport()` no implementados como componentes dedicados.
- [ ] **apple-experience-design**: guard `isValidProp={isPropValid}` ausente en `MotionFeaturesProvider.tsx:10` (seguro hoy; requerido antes de props custom en motion).
- [ ] **web-design-guidelines**: `touch-action: manipulation` en interactivos sin uso (0 matches).
- [ ] **industrial-brutalist-ui**: tokens `telemetry-*` y componentes de dashboard admin sin implementar (pre-impl esperado).

## Falsos positivos descartados (verificados y resueltos)

- [x] **anti-pattern-single-queryclient** (react-component-testing): los `new QueryClient` en tests son create-per-test vía `makeQueryClient()` en `render-utils.tsx` — patrón aceptable, no compartido.
- [x] **anti-pattern-use-callback** (react-doctor): `useCallback` en `apps/web/src/shared/lib/use-focus-trap.ts:3,20,48` está justificado por la excepción documentada (handlers de addEventListener en hook interactivo).
- [x] **anti-pattern-use-memo** (react-doctor): solo menciones en comentarios que explican por qué NO se usa (0 instancias reales).
- [x] **config/zero-hex-literals** (qa-visual): los `bg-[var(--token)]` son design tokens CSS variables, NO hex literals — regex del check matcheaba `bg-\[`.
- [x] **anti-pattern-direct-import** (sileo): `import { sileo } from 'sileo'` en `apps/web/src/shared/lib/toast.ts:12` es el wrapper singleton permitido, no consumo directo de componentes.

## Verificaciones transversales PASS

- `h-screen` sin uso — `min-h-[100dvh]` presente (32+).
- 0 hex literals en componentes TSX — solo tokens.
- 0 `lucide-react`/FontAwesome — 49 imports Phosphor, todos `*Icon`.
- 0 `framer-motion` — 54 imports `motion/react`.
- `MotionConfig reducedMotion="user"` en root (`MotionFeaturesProvider.tsx:10`); `prefers-reduced-motion` en JS (`HeroReveal.tsx:19`, `ScrollReveal.tsx:33`).
- Sileo como Toaster único (`layout.tsx:7,146`); 0 Sonner/react-toastify/react-hot-toast.
- `color-scheme: dark` (`globals.css:22`); tokens en `app/tokens/base.css` + `theme.css`; `lang="es"`.
- GSAP restringido a `src/landing/` (70 refs en landing, 0 en games/).
- `reactCompiler: true` (`next.config.mjs:9`); `cacheComponents` ausente (correcto por CSP-7); `proxy.ts` existe.
- Fuentes Outfit + Geist Sans/Mono mapeadas a CSS variables (`layout.tsx:29-45`).
- `tabular-nums` en displays numéricos (12 matches); `aria-live` en regiones de status (86 matches).

## Estado

- Skill-sync: AGENTS.md regenerado y validado (todas las skills actualizadas indexadas).
- Reporte versionado incluido en el PR #1152.
