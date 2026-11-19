# Verify-skills — Grupo design (2026-11-06)

Verificación del contenido de las 9 skills del grupo `design` contra el código real
del repo, tras el deep refresh de esta ejecución. Reparto en 2 sub-agentes
(5 + 4 skills). Verificación read-only: no se editó código ni skills durante el
chequeo.

## Tabla consolidada

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| accessibility | 11 | 0 | 2 | 0 | 0 | 82% | OK |
| apple-experience | 9 | 0 | 0 | 0 | 3 | 86% | OK |
| brutalist-skill | 4 | 0 | 0 | 0 | 0 | 100% | OK |
| landing-page-patterns | 14 | 1 | 2 | 0 | 0 | 89% | Violation |
| redesign-skill | 6 | 0 | 1 | 0 | 1 | 86% | OK |
| seo | 15 | 0 | 0 | 0 | 0 | 100% | OK |
| soft-skill | 11 | 1 | 0 | 0 | 1 | 91% | Violation |
| taste-skill | 18 | 1 | 0 | 1 | 0 | 94% | Violation |
| web-design-guidelines | 17 | 0 | 0 | 0 | 3 | 100% | OK |

Totales: 105 reglas verificadas · 0 en estado OK limpio de violaciones en 6 skills ·
3 skills con hallazgo · 1 drift resuelto en este mismo PR.

## VIOLATIONS

- [ ] **V1 — `soft-skill` / `no-h-screen`** · severidad: error (declarada)
  - Evidencia: `apps/web/app/layout.tsx:148` → `<main id="main-content" className="min-h-screen">`
  - Análisis: el target grep busca `h-screen` y `min-h-screen` lo contiene como
    substring. La regla del proyecto (AGENTS.md) prohíbe `h-screen`, no
    `min-h-screen`. El `<body>` ya usa `min-h-[100dvh]` correctamente.
  - Veredicto propuesto: **falso positivo del patrón de grep**. Requiere
    anclar el regex a `(?<!min-)h-screen` en `rules.yaml` para no volver a
    marcarlo. Decisión humana: corregir el patrón o cambiar el `<main>`.

- [ ] **V2 — `taste-skill` / `no-hardcoded-hex`** · severidad: error
  - Evidencia: `apps/web/src/lobby/ui/GameCard.tsx:60` →
    `shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]`
  - Análisis: el regex `#[0-9a-fA-F]{6}` no casa con ninguna cadena de esa
    línea; el valor es un `rgba()` con opacidad, no un hex literal. El mismo
    directorio ya resuelve el caso con `var(--shadow-inner)`
    (`DoubleBezelCard.tsx:32`).
  - Veredicto propuesto: **falso positivo del regex**; el fondo real es un
    candidato de limpieza legítimo (usar el token `--shadow-inner`), no una
    violación de hex. Decisión humana: tokenizar o descartar.

- [ ] **V3 — `landing-page-patterns` / `gsap-not-framer-marketing`** · severidad: error
  - Evidencia: `apps/web/src/landing/LiveActivityFeed.tsx:24` →
    `import { AnimatePresence, motion } from 'motion/react';`
  - Análisis: la regla exige GSAP exclusivamente en la landing marketing. La
    convención del repo es más matizada: GSAP para *scrolltelling*, `motion/react`
    para UI. Un feed de actividad en vivo es UI, no scrolltelling.
  - Veredicto propuesto: **la regla necesita matizarse, no el código**. Decisión
    humana: acotar la regla a scroll/parallax o exentar componentes de lista.

## DRIFT

- [x] **D1 — `taste-skill` / `motion-version`** — RESUELTO en este PR.
  - `rules.yaml` declaraba `expect: "motion@^13"` y "project pins ^13.1.1",
    mientras `apps/web/package.json:50` tiene `motion: "^14.8.0"`.
  - Corregido a `expect: "motion@^14"` y descripción sincronizada con
    `^14.8.0`, en el commit `chore(skills): sync taste-skill motion version rule`.

## NOT_IMPL

Reglas con target existente pero cuya funcionalidad aún no está implementada.
Ninguna es una violación: son pre-implementación legítima o no automatizables.

- [ ] `accessibility` / `no-autodismiss-results` — los `setTimeout` en
  `CoinFlipAnimation.tsx` y `useRevealTimeline.ts` son de animación, no de
  auto-cierre de resultados. El patrón no existe aún.
- [ ] `accessibility` / `color-independence` — patrón visual "icono + texto +
  color"; no verificable por grep, requiere `llm-eval`.
- [ ] `landing-page-patterns` / `live-activity-feed` — `DuelResolved` no aparece
  literalmente en la landing; la suscripción se abstrae por hooks/WS.
- [ ] `landing-page-patterns` / `cta-secondary-in-nav` — no verificable como
  grep semántico.
- [ ] `redesign-skill` / `deprecated-markers` — no hay marcadores `@deprecated`
  en el código de componentes.

## UNKNOWN (llm-eval, no determinable por grep)

- [ ] `apple-experience` — `liquid-glass-text-contrast`, `one-accent`,
  `route-transitions-native`, `phosphor-icon-suffix`, `gsap-hover-asymmetry`.
  Requieren render en navegador o auditoría visual.
- [ ] `redesign-skill` — un criterio de tipo visual sin verificador directo.
- [ ] `soft-skill` — `semantic-headings`.
- [ ] `web-design-guidelines` — `autoplay-controls`, `gesture-alternatives`,
  `accessible-media`.

## Observaciones de contexto

- Versiones del repo confirmadas contra `apps/web/package.json`: next `16.4.3`,
  react `^19.3.1`, tailwindcss `4.2.4` (pin exacto), gsap `^3.15.0`,
  motion `^14.8.0`, `@phosphor-icons/react` `^2.1.0`,
  `@axe-core/playwright` `^4.14.0`.
- `seo`, `brutalist-skill` y `web-design-guidelines` pasan todas sus reglas
  mecánicamente verificables sin hallazgos.
- Ninguna de las 3 violaciones se detectó en las skills que se actualizaron en
  esta ejecución excepto V2, cuya causa es el regex de la regla, no el contenido
  recién escrito.
- [ ] Verify-skills: fallo/resultado vacio el 2026-11-18 (revisar manualmente)
