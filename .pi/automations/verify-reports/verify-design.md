# Verify-skills — Grupo design (2026-09-14)

Ejecución: Fase 6 de `update-skills-design.md` reproducida manualmente (read-only).
Método: Fase A/B determinista (`verify-skills/references/type-verification.md`) + pasada de falsos positivos de Fase C contra el código real, contrastada con el run del 2026-09-08.
Targets: `apps/web/src/`, `apps/web/app/globals.css`. Alcance: 9 skills, 136 reglas.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| accessibility | 14 | 0 | 1 | 0 | 0 | 93% | Completo |
| apple-experience | 8 | 0 | 1 | 0 | 4 | 89% | Completo |
| brutalist-skill | 8 | 2 | 4 | 0 | 0 | 57% | Violation! |
| landing-page-patterns | 12 | 0 | 4 | 0 | 0 | 75% | Parcial |
| redesign-skill | 9 | 0 | 2 | 0 | 0 | 82% | Completo |
| seo | 14 | 0 | 1 | 0 | 0 | 93% | Completo |
| soft-skill | 11 | 0 | 0 | 0 | 1 | 100% | Completo |
| taste-skill | 18 | 0 | 1 | 0 | 0 | 95% | Completo |
| web-design-guidelines | 16 | 0 | 1 | 1 | 3 | 89% | Completo |

Totales: 110 OK | 2 VIOLATION | 15 NOT_IMPL | 1 DRIFT | 8 UNKNOWN. Coverage del grupo: 86% (110/128).

## VIOLATION (2)

- [ ] `brutalist-skill/no-gradients` (error) — `gradient` aparece en producción: `apps/web/src/duels/ui/DuelContent.tsx:188` (`radial-gradient(...)`), `landing/HeroSection.tsx`, `games/*/…`, ~22 archivos. Caveat de sustrato: el proyecto eligió sustrato glass/Apple; la skill brutalista es opt-in y no es el sustrato global.
- [ ] `brutalist-skill/no-drop-shadows` (error) — `box-shadow`/`--shadow-glow-accent` en `lobby/ui/GameCard.tsx`, `lobby/tier-select/TierCard.tsx`, `shared/ui/badge.tsx`. Mismo caveat de sustrato.

## NOT_IMPL — Gaps reales (verificados contra código)

- [ ] `accessibility/skip-link` — `apps/web/app/layout.tsx` no importa un skip link `sr-only` (posible render vía AppShell; revisar).
- [ ] `apple-experience/route-transitions-native` — sin `transitionTypes`/`ViewTransition` en `apps/web/**/*.tsx`.
- [ ] `brutalist-skill/no-border-radius` — `--radius: 0.75rem` en `apps/web/app/tokens/base.css`; el sustrato brutalista no está adoptado.
- [ ] `brutalist-skill/substrate-consistency` — sin keyword `Swiss` en el código.
- [ ] `brutalist-skill/mono-ligatures-disabled` — sin `font-variant-ligatures: none`.
- [ ] `brutalist-skill/semantic-telemetry-tags` — sin `<data>`/`<samp>`/`<kbd>`.
- [ ] `landing-page-patterns/hero-has-trust-cue` — `HeroSection.tsx` sin enlace `roninchain.com` (trust badges sin enlace al explorador).
- [ ] `landing-page-patterns/live-activity-feed` — sin suscripción a `DuelResolved` en `landing/**`.
- [ ] `landing-page-patterns/cta-secondary-in-nav` — sin CTA secundaria en `LandingNav.tsx`.
- [ ] `landing-page-patterns/final-cta-after-trust` — sin CTA `Conectar` en `app/page.tsx`.
- [ ] `redesign-skill/shadcn-customized` — no existe `apps/web/src/components/ui/` con componentes shadcn.
- [ ] `redesign-skill/motion-tokens-in-css` — sin variables `--motion-` en CSS.
- [ ] `seo/nextjs-metadata-api` — sin `metadataBase` en `apps/web/app/layout.tsx`.
- [ ] `taste-skill/compound-component-pattern` — no existe `apps/web/src/components/` (el repo usa otra organización).
- [ ] `web-design-guidelines/shadcn-cn-package` — paquete `cn` no instalado (el repo usa `clsx` + `tailwind-merge`).

## Falsos positivos descartados (Fase C)

- [x] `accessibility/no-outline-none-without-replacement` — `outline-none` se usa emparejado con `focus-visible:ring-2 focus-visible:ring-ring` (`apps/web/src/duels/ui/CancelledState.tsx:63`). El reemplazo existe.
- [x] `accessibility/no-autodismiss-results` — el anti-pattern `setTimeout` matchea timers legítimos (p. ej. `ChessGame.tsx:62`, `drawTimerRef`), no auto-dismiss de resultados. Regla demasiado amplia.
- [x] `brutalist-skill/no-translucency` — matchea la descripción de un test (`apps/web/src/design/glass-refraction.test.tsx:4`).
- [x] `landing-page-patterns/no-gambling-vocabulary` — la subcadena `bet` proviene de la clase CSS `justify-between` (`Footer.tsx:8`), no de vocabulario de apuestas.
- [x] `landing-page-patterns/no-center-hero-variance` — `justify-center` en `CTASection.tsx:30` (no hero); regla demasiado amplia.
- [x] `redesign-skill/no-transition-all`, `taste-skill/no-transition-all`, `web-design-guidelines/no-transition-all` — matchean la descripción de test `transitions to optimistic` (`useDuelResultVerification.test.ts:66`), no CSS `transition-all`.
- [x] `redesign-skill/no-hardcoded-hex`, `taste-skill/no-hardcoded-hex`, `web-design-guidelines/no-hex-literals` — literales hex en archivos de test (`ChessBoard.branches.test.tsx:45`), no en componentes de producción.
- [x] `taste-skill/no-inter-font` — la subcadena `Inter` proviene de la palabra `Interactive` en un comentario (`apps/web/src/design/asymmetric-hover.test.tsx:4`).

## Defectos de regla detectados (Fase C)

- [ ] `accessibility/axe-core-version` y `soft-skill/phosphor-version-pin` — `expect` con fragmento JSON (`"@axe-core/playwright": "^4.13.0"`) no cumple el formato `pkg@range` del tipo `version`. Ambas dependencias SÍ están instaladas (`axe ^4.13.0`, `phosphor ^2.1.0` en `apps/web/package.json`) → OK.
- [ ] `accessibility/reduced-motion-motion-config` — target `apps/web/src/providers.{tsx,ts}` matchea 0; el real es `apps/web/src/shared/providers/MotionFeaturesProvider.tsx:10` (`<MotionConfig reducedMotion="user">`) → OK.
- [ ] `accessibility/focus-visible-globals` — `apps/web/app/globals.css` SÍ define `focus-visible` (3×); el target `apps/web/src/**` excluye `app/` → OK.
- [ ] `seo/app-layout-noindex` — `robots` no es literal; viene de `privateRouteMetadata` (`site-metadata.ts`) → OK.
- [ ] `seo/json-ld-in-server-components` y `seo/organization-schema-sameas` — `application/ld+json` y `sameAs` viven en `apps/web/src/shared/lib/json-ld.ts`, fuera del target `app/**` → OK.
- [ ] `seo/html-lang-es` — `apps/web/app/layout.tsx:63` tiene `lang="es"`; el regex `html.*lang` no cruza líneas → OK.
- [ ] `seo/no-opacity-zero-seo-content` — regex `opacity.*0` matchea `opacity-70` (`GamesSection.tsx:52`); acotar a `opacity-0\b` → OK.
- [ ] `seo/no-web3-providers-on-landing` — `QueryProvider` es TanStack Query (data fetching), no wallet; la regla asume un provider Web3 → OK.
- [ ] `taste-skill/no-emoji` — regex inválida `[\x{1F300}-\x{1F9FF}]` (JS no soporta `\x{}`); sin emojis en el código → OK.
- [ ] `web-design-guidelines/next-resolved-version` — `expect: "next: 16.3.3"` no es `pkg@range`; `apps/web/package.json` declara `next ^16.3.4` → DRIFT informativo (skill ya documentó el bump).

## Notas

- Los 2 VIOLATION reales son del sustrato brutalista, elegido como opt-in; no reflejan un defecto del sustrato glass/Apple del proyecto.
- 8 UNKNOWN corresponden a `llm-eval` (apple-experience ×4, soft-skill ×1, web-design-guidelines ×3); requieren evaluación semántica y no bloquean.
- El run previo (2026-09-08) ya había corregido `redesign-skill/incremental-migration` (el feature flag existe en `apps/web/src/shared/lib/feature-flags.ts`) — confirmado en esta pasada.
- Verify-skills es read-only: no se editó código ni skills.
- Verify-skills: reporte versionado en verify-reports/verify-design.md (incluido en el PR).
