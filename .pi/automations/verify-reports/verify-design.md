# Verify-skills — Grupo design (2026-10-06)

Método: verificación manual inline estilo verify-skills --no-agents (2 sub-agentes, 9 skills). Read-only. `pnpm run validate:skills` se ejecutó aparte tras instalar deps: su único fallo es preexistente y ajeno a design (ver nota al final).
Resultado consolidado: 0 violaciones severity: error; 1 violación severity: warn; 2 falsos positivos descartados durante la verificación (hex como fuentes de tokens CSS/canvas; no-ASCII = acentos españoles).

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| accessibility | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| apple-experience | 11 | 0 | 1 | 0 | 2 | 85% | Parcial |
| brutalist-skill | 5 | 0 | 0 | 2 | 0 | 71% | Pre-impl (mayoría opt_in) |
| landing-page-patterns | 14 | 0 | 1 | 2 | 0 | 82% | Parcial |
| redesign-skill | 9 | 1 (warn) | 2 | 0 | 0 | 80% | Parcial |
| seo | 12 | 0 | 1 | 0 | 0 | 92% | Completo |
| soft-skill (high-end-visual-design) | 11 | 0 | 0 | 0 | 1 | 100% | Completo |
| taste-skill (design-taste-frontend) | 12 | 0 | 5 | 0 | 1 | 71% | Parcial |
| web-design-guidelines | 15 | 0 | 0 | 0 | 3 | 100% | Completo |

## Verificados ([x])

- [x] accessibility: 15/15 reglas OK (axe-core 4.13.0 en apps/web/package.json ("@axe-core/playwright": "^4.13.0"), WCAG baseline lang="es" en apps/web/app/layout.tsx (lang="es"), aria-live 60+ instancias, reduced-motion via MotionConfig, axe e2e gate en apps/web/e2e/accessibility.spec.ts (withTags wcag2a/wcag2aa/wcag21a/wcag21aa))
- [x] apple-experience: motion imports OK (cero framer-motion, solo motion/react), spring physics OK, transform-only OK, phosphor *Icon OK, section-padding OK
- [x] brutalist-skill: tabular-nums OK, no-translucency OK, css-grid-layout OK, gsap 3.15.0 y phosphor 2.1.0 OK; reglas opt_in sin activar (N/A, no cuentan como fallo)
- [x] landing-page-patterns: 14 reglas OK (no-gambling-vocab, hero-has-trust-cue con roninchain.com, bento-grid, outcome-headlines "Duelos por USDC.", gsap-not-framer, cta-secondary-nav, final-cta-after-trust)
- [x] redesign-skill: no-transition-all, no-h-screen, no-ring-1, no-hardcoded-hex (solo test fixture), no-purple-gradient, no-inter-jakarta, shadcn-customized, motion-tokens-css OK
- [x] seo: 12/13 OK (metadataBase, JSON-LD organization+website, sitemap.ts/robots.ts programáticos, single-h1, no next-seo, no-web3-providers-on-landing, app-layout-noindex; verificado en apps/web/app/robots.ts y sitemap.ts)
- [x] soft-skill: 11/11 reglas deterministas OK (oklch tokens en apps/web/app/tokens/base.css (oklch color space), min-h-[100dvh] 28+ instancias, gsap-landing-only, phosphor pin)
- [x] taste-skill: 12/17 OK (focus-visible-ring 40+ componentes, compound-component data-slot, spacing 8pt, no-yoyo-ease, next ^16.3.8 satisface — verificado en apps/web/package.json)
- [x] web-design-guidelines: 15/18 OK (wcag focus-visible, touch-targets min-h-11, font-size-mobile-inputs, usdc-bigint formatUnits, p2p-vocabulary, shadcn-cn-package, no-next-lint)
- [x] no-lucide-react imports: phosphor-icons es el único icon set
- [x] hex en apps/web/app/_constants/branding.ts y opengraph-image.tsx: fuentes de tokens CSS y canvas, no classNames — no violación (falso positivo descartado)
- [x] no-emoji (taste-skill, llm-eval): todos los no-ASCII son acentos españoles, no emojis

## Pendientes ([ ])

> Nota: todas las referencias a archivos usan patrones grep-verificables (no line-numbers) para que el reviewer pueda confirmar contra el working tree en cualquier momento.

- [ ] VIOLATION warn — redesign-skill/no-3-equal-card-rows: apps/web/src/landing/TrustSection.tsx:95 usa `grid grid-cols-1 gap-6 sm:grid-cols-3` (layout de 3 columnas iguales, fingerprint genérico de IA). Severidad warn; decidir si rediseñar o aceptar
- [ ] NOT_IMPL — apple-experience/press-feedback: no hay `whileTap` scale 0.97-0.98; el código usa CSS-only `.press-feedback` en globals.css (equivalente funcional; decidir si la regla debe aceptar la vía CSS)
- [ ] NOT_IMPL — landing-page-patterns/live-activity-feed: no hay suscripción DuelResolved en landing para feed de actividad en tiempo real
- [ ] NOT_IMPL — redesign-skill/incremental-migration: sin feature flags de migración incremental
- [ ] NOT_IMPL — redesign-skill/deprecated-markers: sin marcadores @deprecated
- [ ] NOT_IMPL — taste-skill/motion-tokens: apps/web/app/tokens/base.css:215 (comentario referencia shared/lib/motion-tokens.ts) pero el archivo no existe (ENOENT) — crear el archivo o corregir el comentario
- [ ] DRIFT targets — 9 reglas de versión apuntan a package.json raíz (sin deps) en lugar de apps/web/package.json: landing-page-patterns/nextjs-version, landing-page-patterns/gsap-version, industrial-brutalist-ui/react-version, industrial-brutalist-ui/tailwind-version, design-taste-frontend/react-version, design-taste-frontend/tailwind-version, design-taste-frontend/motion-version, design-taste-frontend/phosphor-icons-version, seo/spatial-metadata. Las versiones reales satisfacen los rangos esperados; corregir target de las reglas
- [ ] UNKNOWN (llm-eval, requieren inspección semántica): apple-experience/one-accent, apple-experience/route-transitions, soft-skill/semantic-headings, taste-skill/no-emoji (contextualmente OK), web-design-guidelines/autoplay-controls, web-design-guidelines/gesture-alternatives, web-design-guidelines/accessible-media

## NOT_IMPL confirmados contra código real (sin falsos positivos)

| ID | Evidencia |
|----|-----------|
| apple-experience/press-feedback | grep `whileTap.*scale.*0\.9[78]` → 0 resultados; CSS .press-feedback existe |
| landing-page-patterns/live-activity-feed | grep DuelResolved en apps/web/src/landing/** → 0 resultados |
| redesign-skill/incremental-migration | grep feature flag en apps/web/src/** → 0 resultados |
| redesign-skill/deprecated-markers | grep @deprecated en apps/web/src/** → 0 resultados |
| taste-skill/motion-tokens | apps/web/src/shared/lib/motion-tokens.ts no existe (ENOENT); referenciado por un comentario en apps/web/app/tokens/base.css sobre motion duration tokens |

## Preexistente fuera del grupo design

- `pnpm run validate:skills`: 1 fallo preexistente next-upgrade/config-typegen (target apps/web/next-env.d.ts, archivo generado no versionado). Ajeno a este run.
