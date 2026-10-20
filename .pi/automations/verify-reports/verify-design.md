# Verify-skills — Grupo design (2026-10-21)

## Tabla resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Reglas | Coverage | Estado |
|-------|----|------|-------|-------|-----|--------|----------|--------|
| accessibility | 14 | 0 | 0 | 1 | 0 | 15 | 93% | ✅ Completo |
| apple-experience | 6 | 0 | 1 | 0 | 6 | 13 | 86% | ✅ Completo |
| brutalist-skill | 5 | 1 | 1 | 1 | 0 | 8 | 63% | ⚠️ Violación! |
| landing-page-patterns | 13 | 2 | 1 | 0 | 0 | 16 | 81% | ⚠️ Violación! |
| redesign-skill | 8 | 1 | 2 | 0 | 0 | 11 | 73% | ⚠️ Violación! |
| seo | 13 | 0 | 1 | 0 | 0 | 14 | 93% | ✅ Completo |
| soft-skill | 9 | 0 | 1 | 0 | 0 | 12 | 90% | ✅ Completo |
| taste-skill | 12 | 0 | 1 | 0 | 1 | 15 | 86% | ✅ Completo |
| web-design-guidelines | 15 | 0 | 1 | 0 | 3 | 18 | 88% | ✅ Completo |

---

## NOT_IMPL

| Skill | Regla | Detalle |
|-------|-------|---------|
| brutalist-skill | `ascii-decoration` | No se encontró patrón `[ LABEL ]` (ASCII brackets) en `.tsx/.ts` |
| landing-page-patterns | `live-activity-feed` | No se encontró `DuelResolved` en landing — feed no implementado |
| redesign-skill | `incremental-migration` | No se encontró "feature flag" — rediseños sin migración incremental |
| redesign-skill | `deprecated-markers` | No se encontró `@deprecated` — sin marcadores de deprecación |
| apple-experience | `reduced-transparency-graduated` | No se encontró `prefers-reduced-transparency` en `.css` |
| seo | `nextjs-metadata-api` | `metadataBase` no encontrado en `layout.tsx` |
| soft-skill | `min-h-dvh` | `min-h-[100dvh]` no encontrado (solo `min-h-screen`) |
| web-design-guidelines | `delayed-feedback` | Sin spinner/feedback visible en <100ms |

---

## VIOLATIONS (4)

| Skill | Regla | Archivo:Linea | Severidad |
|-------|-------|---------------|-----------|
| brutalist-skill | `no-translucency` | `design/glass-refraction.test.tsx:4` | error |
| landing-page-patterns | `no-center-hero-variance` | `HeroSection.tsx:140` | warn |
| landing-page-patterns | `gsap-not-framer-marketing` | `LiveActivityFeed.tsx:24`, `HeroReveal.tsx:34` | error |
| redesign-skill | `no-hardcoded-hex` | `canvas-tokens.test.ts:35,37,39,40,44,45,49,51,53,54,73,78,87,89` | error |

### Notas
- **`no-translucency` (brutalist)**: Feature `glass-refraction` usa `backdrop-filter`. Si brutalist no se aplica a CryptoDuels, actualizar target de la regla.
- **`gsap-not-framer-marketing` (landing)**: `motion/react` (rebrand framer-motion) en landing. Regla debería ser `anti-pattern` en vez de `config`.
- **`no-hardcoded-hex` (redesign)**: Todos hex son test fixtures para parsing de color — no styling real. Excluir `*.test.ts` del target.
- **`no-center-hero-variance` (landing)**: Hero usa `justify-center` en mobile-first. Es una variance documentada, no un error.

---

## DRIFT (3)

| Skill | Regla | Detalle |
|-------|-------|---------|
| accessibility | `axe-core-version` | `@axe-core/playwright@^4.13.0` instalado, esperado `^4.14.0` |
| brutalist-skill | `tailwind-v4-theme` | `tailwindcss@4.2.4` en `apps/web/package.json`, no en root |

---

## REGEX PROBLEMS (soft-skill rules.yaml)

| ID | Regex actual | Problema | Sugerida |
|----|-------------|----------|----------|
| `no-hex-in-classname` | `"bg-\\[#|text-\\[#|border-\\[#\|className.*#\\w{6}"` | `\#` no es escape válido en JS regex | `"bg-\\[#[0-9a-fA-F]|text-\\[#[0-9a-fA-F]|border-\\[#[0-9a-fA-F]|className.*#\\w{6}"` |
| `no-hardcoded-radius` | `"rounded-\\[calc\\(.*\\* \\d+\\.\\d+\)"` | Falta escape del `]` final | `"rounded-\\[calc\\(.*\\* \\d+\\.\\d+\\)"` |

---

## Cobertura general

**Cobertura promedio**: 84% (excluyendo UNKNOWN de llm-eval)
**Estado general**: 6/9 skills completas ✅, 3/9 con violaciones ⚠️

### Acciones post-merge necesarias
- [ ] Corregir regex en `soft-skill/references/rules.yaml` (2 reglas con parse error)
- [ ] Verificar si `glass-refraction.test.tsx` debería excluirse de `no-translucency` rule
- [ ] Considerar mover `motion/react` imports de landing a GSAP-only
- [ ] Actualizar `@axe-core/playwright` a `^4.14.0`