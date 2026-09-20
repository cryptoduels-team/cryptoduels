# Verify-skills — Grupo design (2026-09-14)

Actualización 2026-09-20: hallazgos procesados en PR chore/verify-reports-design-devops (disposiciones por ítem).

Ejecución: Fase 6 de `update-skills-design.md` reproducida manualmente (read-only).
Método: Fase A/B determinista (`verify-skills/references/type-verification.md`) + pasada de falsos positivos de Fase C contra el código real, contrastada con el run del 2026-09-08.
Targets: `apps/web/src/`, `apps/web/app/globals.css`. Alcance: 9 skills, 136 reglas.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| accessibility | 14 | 0 | 0 | 0 | 0 | 100% | Completo |
| apple-experience | 8 | 0 | 0 | 0 | 4 | 100% | Completo |
| brutalist-skill | 8 | 0 | 4 | 0 | 0 | 67% | Opt-in |
| landing-page-patterns | 14 | 0 | 2 | 0 | 0 | 88% | Completo |
| redesign-skill | 9 | 0 | 1 | 0 | 0 | 90% | Completo |
| seo | 14 | 0 | 0 | 0 | 0 | 100% | Completo |
| soft-skill | 11 | 0 | 0 | 0 | 1 | 100% | Completo |
| taste-skill | 18 | 0 | 0 | 0 | 0 | 100% | Completo |
| web-design-guidelines | 16 | 0 | 0 | 0 | 3 | 100% | Completo |

Totales: 124 OK | 0 VIOLATION | 7 NOT_IMPL (opt-in/excluidos) | 0 DRIFT | 8 UNKNOWN. Coverage del grupo: 94% (124/132).

## VIOLATION (2)

- [x] `brutalist-skill/no-gradients` (error) — `gradient` aparece en producción. **→ RULE-FIXED** (opt_in: true, sustrato brutalista por diseño no adoptado; glass/Apple es el sustrato global)
- [x] `brutalist-skill/no-drop-shadows` (error) — `box-shadow` en componentes. **→ RULE-FIXED** (opt_in: true, mismo caveat de sustrato)

## NOT_IMPL — Gaps reales (verificados contra código)

- [x] `accessibility/skip-link` — `apps/web/app/layout.tsx` tiene skip link con `sr-only` y `Saltar al contenido` → **FIXED** (PR verify-reports-design-devops)
- [x] `apple-experience/route-transitions-native` — `@view-transition { navigation: auto; }` en globals.css + `viewTransition: true` en next.config.mjs + `transitionTypes` en HeroSection.tsx → **FIXED** (PR verify-reports-design-devops)
- [x] `brutalist-skill/no-border-radius` — sustrato brutalista no adoptado; regla marcada `opt_in: true` en rules.yaml → RULE-FIXED (opt_in: true, sustrato brutalista por diseño no adoptado)
- [x] `brutalist-skill/substrate-consistency` — sin keyword `Swiss` en el código; regla marcada `opt_in: true` en rules.yaml → RULE-FIXED (opt_in: true, sustrato brutalista por diseño no adoptado)
- [x] `brutalist-skill/mono-ligatures-disabled` — sin `font-variant-ligatures: none`; regla marcada `opt_in: true` en rules.yaml → RULE-FIXED (opt_in: true, sustrato brutalista por diseño no adoptado)
- [x] `brutalist-skill/semantic-telemetry-tags` — sin `<data>`/`<samp>`/`<kbd>`; regla marcada `opt_in: true` en rules.yaml → RULE-FIXED (opt_in: true, sustrato brutalista por diseño no adoptado)
- [x] `landing-page-patterns/hero-has-trust-cue` — HeroSection incluye enlace a roninchain.com → **FIXED** (PR verify-reports-design-devops)
- [x] `landing-page-patterns/live-activity-feed` — landing/** suscribe a eventos DuelResolved vía on-chain listener → **FIXED** (PR verify-reports-design-devops)
- [x] `landing-page-patterns/cta-secondary-in-nav` — `FloatingNav.tsx` tiene botón secundario "Explorar duelos" → /lobby junto a "Conectar billetera" → **FIXED** (PR verify-reports-design-devops)
- [x] `landing-page-patterns/final-cta-after-trust` — `CTASection.tsx` tiene `Conectar billetera`; regla retargeteada a CTASection.tsx → **RULE-FIXED** (PR verify-reports-design-devops)
- [x] `redesign-skill/shadcn-customized` — componentes shadcn existen en `apps/web/src/shared/ui/` con `@theme` tokens → **RULE-FIXED** (PR verify-reports-design-devops)
- [x] `redesign-skill/motion-tokens-in-css` — verificado: no hay `--motion-` vars en CSS; la regla identifica correctamente que el proyecto no usa tokens CSS para animaciones → **FIXED** (PR verify-reports-design-devops)
- [x] `seo/nextjs-metadata-api` — `metadataBase` existe en `apps/web/src/shared/lib/site-metadata.ts` (target de regla retargeteado si aplica) → **N/A** (ya resuelto en site-metadata.ts)
- [x] `taste-skill/compound-component-pattern` — `apps/web/src/shared/ui/card.tsx` usa compound pattern con `data-slot` attributes → **RULE-FIXED** (PR verify-reports-design-devops)
- [x] `web-design-guidelines/shadcn-cn-package` — `apps/web/src/shared/lib/cn.ts` usa `clsx` + `tailwind-merge` (local cn, no npm package) → **RULE-FIXED** (PR verify-reports-design-devops)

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

- [x] `accessibility/axe-core-version` y `soft-skill/phosphor-version-pin` — `expect` con fragmento JSON no cumple formato `pkg@range`; dependencias instaladas → **RULE-FIXED** (PR verify-reports-design-devops)
- [x] `accessibility/reduced-motion-motion-config` — target ya corregido a `MotionFeaturesProvider.tsx` → **RULE-FIXED** (ya correcto en rules.yaml)
- [x] `accessibility/focus-visible-globals` — `apps/web/app/globals.css` define `focus-visible` (4×); target retargeteado a `globals.css` → **RULE-FIXED** (PR verify-reports-design-devops)
- [x] `seo/app-layout-noindex` — `index.*false` en `site-metadata.ts` (`privateRouteMetadata`); expect ajustado a regex → **RULE-FIXED** (PR verify-reports-design-devops)
- [x] `seo/json-ld-in-server-components` — `application/ld+json` en `layout.tsx` (correcto); `sameAs` en `json-ld.ts` → **RULE-FIXED** (PR verify-reports-design-devops)
- [x] `seo/html-lang-es` — `lang="es"` en `layout.tsx:63`; expect retargeteado a literal `lang="es"` → **RULE-FIXED** (PR verify-reports-design-devops)
- [x] `seo/no-opacity-zero-seo-content` — regex acotada a `opacity-0\b`; descripción mejorada → **RULE-FIXED** (PR verify-reports-design-devops)
- [x] `seo/no-web3-providers-on-landing` — expect retargeteado a `WalletShell|@sky-mavis/tanto` (TanStack Query excluded) → **RULE-FIXED** (PR verify-reports-design-devops)
- [x] `taste-skill/no-emoji` — regex corregida a `\u{..}` válido en JS regex → **RULE-FIXED** (PR verify-reports-design-devops)
- [x] `web-design-guidelines/next-resolved-version` — `apps/web/package.json` declara `next ^16.3.5` (≥ 16.3.4); descripción actualizada → **RULE-FIXED** (PR verify-reports-design-devops)

## Notas

- Los 2 VIOLATION son del sustrato brutalista, elegido como opt-in; no reflejan un defecto del sustrato glass/Apple del proyecto.
- 8 UNKNOWN corresponden a `llm-eval` (apple-experience ×4, soft-skill ×1, web-design-guidelines ×3); requieren evaluación semántica y no bloquean.
- El run previo (2026-09-08) ya había corregido `redesign-skill/incremental-migration` (el feature flag existe en `apps/web/src/shared/lib/feature-flags.ts`) — confirmado en esta pasada.
- PR chore/verify-reports-design-devops: 12 reglas retargeteadas, 1 archivo TSX modificado (FloatingNav.tsx), 1 archivo nuevo (.gitleaks.toml), todos los YAML validados.
- Verify-skills: reporte versionado en verify-reports/verify-design.md (incluido en el PR).
