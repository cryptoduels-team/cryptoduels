---
name: accessibility
description: Audit and improve web accessibility following WCAG 2.2 guidelines for CryptoDuels. Use when asked to "improve accessibility", "a11y audit", "WCAG compliance", "screen reader support", "keyboard navigation", "make accessible", or working on game UI, wallet flows, or duel screens.
license: MIT
metadata:
  author: web-quality-skills (adapted for CryptoDuels)
  version: "2.9"
  stack: Next.js 16.4.5, React 19.3.1, Tailwind v4.2.4, shadcn/ui (Base UI v4+ / Radix fallback), motion 13, Playwright 1.65.0
  updated: "2026-11-24"
  verified: "2026-11-24"
  wcag_baseline: "WCAG 2.2 — REC 5 Oct 2023 (actualización 12 Dec 2024, errata); ISO/IEC 40500:2025; ISO/IEC 40500:2026 expected late 2026"
  wcag3_watch: "WCAG 3.0 drafts + Explainer September 2026 (conformance approach: nivel único + tags — Physical harm, Risk, Barrier, Friction — y Reporting Tiers 1–6, Tier 3 = conformidad completa; no adoptable yet — final ~2028-2030; WCAG 2 no se deprecara hasta anos despues de WCAG 3)"
  aria_watch: "WAI-ARIA 1.3 Working Draft (4 Jun 2026, sin cambio de estatus; Latest Recommendation = ARIA 1.2)"
  axe_watch: "axe-core 4.14.1 (2026-11-16) / @axe-core/playwright 4.14.0 — repo pin ^4.14.0 en apps/web (su rango ~4.14.0 resuelve axe-core 4.14.1 al reinstalar)"
scope: frontend
auto_invoke:
  - "Use when asked to \"improve accessibility\", \"a11y audit\", \"WCAG compliance\", \"screen reader support\", \"keyboard navigation\", \"make accessible\", or working on game UI, wallet flows, or duel screens"
---

# Accessibility (a11y) — CryptoDuels

Comprehensive accessibility guidelines based on WCAG 2.2, adapted for CryptoDuels: a real-time P2P
gaming platform built with Next.js 16.4.5, React 19.3.1, Tailwind CSS v4.2.4, shadcn/ui (Base UI
default from v4, Radix primitives for complex widgets), motion 13 (formerly Framer Motion), and
Playwright 1.65.0.
Target: WCAG 2.2 AA compliance.

**Standards baseline (2026)**:
- WCAG 2.2 (REC 5 Oct 2023; **12 Dec 2024 es la actualización**, no el REC original — errata aplicada) — formalmente **ISO/IEC 40500:2025** (ISO/IEC 40500:2026 esperada late 2026). SC **4.1.1 Parsing fue removida** en 2.2. EN 301 549:2026 ahora referencia **directamente WCAG 2.2** (antes decia "en proceso de actualización a WCAG 2.2; hoy referencia WCAG 2.1"). No habrá WCAG 2.3 (FAQ W3C actualizado mayo 2026). Source: https://www.w3.org/WAI/standards-guidelines/wcag/ y https://www.w3.org/WAI/standards-guidelines/wcag/faq/
- ARIA 1.2 (stable, Latest Recommendation) + ARIA 1.3 **Working Draft (4 Jun 2026)** — sin cambio de estatus; adopcion selectiva donde AT support existe. Source: https://www.w3.org/TR/wai-aria-1.3/
- WCAG 2.2 REC estable — SC 2.5.8 Target Size eligio 24px como minimo (no 44px); ver [WCAG issue #5402](https://github.com/w3c/wcag/issues/5402). CryptoDuels usa 44px como estandar mobile-first (paw-friendly), que cubre el minimo de 24px.
- axe-core **4.14.1** (2026-11-16) como version de referencia del toolchain de tests (repo: `@axe-core/playwright ^4.14.0`, cuyo rango `~4.14.0` resuelve 4.14.1 al reinstalar). Source: https://github.com/dequelabs/axe-core/releases/tag/v4.14.1
- Next.js **16.4.5** (pin real en `apps/web/package.json`): los dos advisories mas recientes (CVE-2026-119351 en GHSA-vc7v-qv4w-wrv8 y CVE-2026-119790 en GHSA-mfr8-8qww-v76h) parchean en `>= 16.4.5`, asi que el pin no arrastra ninguno. 16.4.6 es la latest en npm; el bump no es requisito de a11y. Sources: https://github.com/advisories/GHSA-vc7v-qv4w-wrv8 · https://github.com/advisories/GHSA-mfr8-8qww-v76h
- NVDA 2025 + JAWS 2025 + VoiceOver iOS 26 / macOS Tahoe 26 como test matrix principal
- EAA 2025 (EU): deadline June 28 2025 ya pasó — ver sección EAA más abajo

---

## Compliance legal vigente

### EAA (European Accessibility Act) — si CryptoDuels opera en la UE

El EAA (Directiva EU 2019/882) exige accesibilidad para servicios digitales consumer-facing vendidos
en la UE. **Deadline June 28 2025 ya pasó** — enforcement se intensifica en 2026.

| Aspecto | Detalle |
|---------|---------|
| Estándar técnico | EN 301 549:2026 — ahora referencia **directamente WCAG 2.2** (antes decia "en proceso de actualización a WCAG 2.2; hoy referencia WCAG 2.1 AA") |
| Target práctico | WCAG 2.2 AA (cubre la dirección de EN 301 549) |
| Aplica a | Empresas privadas que vendan a consumidores en la UE, incluidas no-UE |
| Exención microempresa | < 10 empleados **Y** < €2M facturación anual — CryptoDuels puede calificar |
| Penalización máxima | Hasta €30.000 por país miembro más restricción de mercado |
| Obligación adicional | Accessibility statement público visible + procedimiento de conformidad continua |

**Para CryptoDuels**: si la app capta usuarios en la UE, publicar un `Accessibility Statement`
en el footer referenciando WCAG 2.2 AA + canal de contacto. Omitirlo es incumplimiento directo
incluso si la app técnicamente es accesible.

### WCAG 3.0 — horizonte 2028-2030

Los drafts + Explainer actualizados en **septiembre 2026** confirman el conformance approach
cambiado: ya no usa Bronze/Silver/Gold, sino **nivel único + tags** (Physical harm, Risk,
Barrier, Friction) y **Reporting Tiers (Tier 1–6)** — **Tier 3 = conformidad completa**.
El rename "outcomes" → "requirements" (174 ítems) y "Foundational" → "Core Requirements"
del draft anterior se mantiene. **No adoptable aún** — ningún regulador lo
exige, y WCAG 2 no será deprecado hasta años después de la publicación de WCAG 3: "the best
way to prepare for WCAG 3 in the future is to meet WCAG 2.2 success criteria now". Todo lo que se
hace en WCAG 2.2 AA rollforward automáticamente.
Source: https://www.w3.org/WAI/standards-guidelines/wcag/wcag3-intro/

> **Nota (corregido en v2.5)**: no existe ningún "WCAG 2.3 Working Draft" —
> https://www.w3.org/TR/WCAG23/ responde 404 y la overview WAI solo lista 2.0/2.1/2.2 + WCAG 3.
> Source: https://www.w3.org/WAI/standards-guidelines/wcag/

**Nuevas en WCAG 2.2 (9 criterios, ya cubiertos por POUR de esta skill)**:
- 2.4.11 Focus Not Obscured (Minimum) (AA), 2.4.12 Focus Not Obscured (Enhanced) (AAA), 2.4.13 Focus Appearance (AAA)
- 2.5.7 Dragging (AA), 2.5.8 Target Size (AA)
- 3.2.6 Consistent Help (A), 3.3.7 Redundant Entry (A), 3.3.8 Accessible Authentication (Minimum) (AA)
- 3.3.9 Accessible Authentication (Enhanced) (AAA)
**Removida en 2.2**: 4.1.1 Parsing — declarada obsoleta en la Recommendation, ya no es requisito
de conformidad (detectores modernos la ignoran).
Source: https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/ y https://www.w3.org/TR/WCAG22/

**ISO/IEC 40500:2026** — próxima revision de la norma ISO que iguala WCAG 2.2, esperada ~late 2026 (actualmente ISO/IEC 40500:2025 = WCAG 2.2, fuente: https://www.iso.org/standard/91029.html y https://www.w3.org/WAI/standards-guidelines/wcag/)

---

## Stack-specific foundations
Radix/React foundations, foco, teclado, live regions y tokens por stack:
ver `references/framework-and-utilities.md` y `references/components-and-aria.md`.

## Verificacion a11y (axe + Playwright)

Gate: `apps/web/e2e/accessibility.spec.ts` (tags `wcag2a`/`wcag2aa` + `emulateMedia({ reducedMotion: 'reduce' })`).
Resto del toolchain (vitest-axe, CLI, checklist manual): `references/testing.md`.

**Playwright 1.65.0 (pin del repo) — cambio que rompe locators**: el texto que el navegador no
renderiza (texto no asignado a un slot, texto directo dentro de un `<details>` cerrado) **ya no
forma parte del accessible name ni de los aria snapshots**. Esto cambia el resultado de
`getByRole(..., { name })`, `locator.ariaSnapshot()` y `toMatchAriaSnapshot()`. Impacto directo en
CryptoDuels: el acordeón de reglas/FAQ del lobby usa `<details>` colapsado, así que cualquier locator
que hoy tome su nombre del contenido plegado deja de matchear. Regla: nombrar el `<summary>` o el
trigger con texto visible propio (`aria-label` si hace falta), nunca delegando el nombre a contenido
oculto. Es cambio de test-only, no de runtime: no toca el bundle que sirve a los jugadores.
Source: https://github.com/microsoft/playwright/releases/tag/v1.65.0

## Framer Motion: accessible animations

> Patrón completo: [references/A11Y-PATTERNS.md#framer-motion-reduced-motion-patterns](references/A11Y-PATTERNS.md#framer-motion-reduced-motion-patterns)

**Motion 13.x — breaking changes para a11y**:

| Cambio | Impacto | Migracion |
|--------|---------|----------|
| `@emotion/is-prop-valid` eliminado | Propiedades CSS desconocidas NO se filtran mas — pass `style={{}}` con cuidado | Usar `motion.div` para elementos HTML; `motion` solo para SVG/HTML tags conocidos |
| `AnimatePresence` de-interleave (v13) | Child exit animations ya NO bloquean parent enter animations | Para a11y: las animaciones de salida siguen anunciadas al AT, pero el timing cambia — verificar que `role="status"` se mantenga visible durante exit |
| `skipAnimations` en `MotionConfig` (nuevo) | Opcion para deshabilitar TODAS las animaciones sin leer `prefers-reduced-motion` | `<MotionConfig skipAnimations={isReducedMotion}>` — pattern mas robusto que solo `reducedMotion="user"` |
| `AnimatePresence` children reentry fix (13.4.4) | Children no se pegan durante reentry — las animaciones de salida se completan antes de la entrada de nuevo hijo | Para a11y: `aria-live` regions en game results ya no se superponen al cambiar de estado. Source: https://motion.dev/changelog |
| Suspense replay fix (13.4.3) | Animaciones suspendidas se replay correctamente cuando Suspense se resuelve | Para a11y: game result animations no se pierden si el componente se suspende (ej: espera de datos del duel result). Source: https://motion.dev/changelog |

```tsx
// Motion 13.x pattern a11y
import { MotionConfig, AnimatePresence } from 'motion/react'

function App() {
  const prefersReducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  return (
    <MotionConfig
      reducedMotion="user"
      skipAnimations={prefersReducedMotion}
      transition={{ duration: 0.3 }}
    >
      <AnimatePresence mode="wait">
        {/* AnimatePresence mode="wait" es el default — no bloquea enter en exit */}
      </AnimatePresence>
    </MotionConfig>
  )
}
```

`MotionConfig reducedMotion="user"` deshabilita transforms, preserva opacity/color. Para control fino usar `useReducedMotion()`.

| Regla | Implementación |
|-------|---------------|
| Resultados anunciados a AT | `role="status"` + `aria-live="polite"` en contenedor resultado (SC 4.1.3 — ver Robust) |
| Coin flip/dice: reduced-motion | Sustituir transform por fade-opacity |
| Countdown timers | `aria-label` con tiempo restante + `aria-live` |
| Flash/strobe | NUNCA superar 3/segundo — WCAG 2.3.1 |
| GSAP landing | `gsap.matchMedia()` con `(prefers-reduced-motion: no-preference)` |

---

## Motion, flashing and forms
WCAG 2.2.2 (visible pause control, not replaced by `prefers-reduced-motion`), the
three-flashes limit, keep-the-final-state, `clip-path` clipping the focus outline,
and IME-safe Enter: see `references/motion-and-forms.md`.

## WCAG 2.2 POUR — resumen operativo

### Perceivable

**Text alternatives (1.1)**: todos los iconos Phosphor con `aria-hidden="true"` si decorativos.
Ver [A11Y-PATTERNS.md#phosphor-icons](references/A11Y-PATTERNS.md#phosphor-icons).

**Color contrast (1.4.3/1.4.11)**:

| Texto | AA mínimo | AAA |
|-------|-----------|-----|
| Normal (< 1.5em / < 18.66px / < 14pt bold) | 4.5:1 | 7:1 |
| Grande (≥ 1.5em / ≥ 24px / ≥ 18pt bold) | 3:1 | 4.5:1 |
| UI components y gráficos | 3:1 | 3:1 |

Cero hex literals en componentes. Colores vía tokens (`bg-background-subtle`, `text-foreground`).
Si un token tiene contraste insuficiente → fix en `apps/web/app/tokens/base.css`, nunca valor arbitrario
(los tokens de color del design system viven en `apps/web/app/tokens/base.css`; `tokens/theme.css` mapea `@theme inline`; `globals.css` además define reglas globales y remaps (forced-colors)).

**Gotcha axe ≥ 4.11.1 — tokens oklch**: axe-core 4.11.1 subió el umbral de luminancia relativa de
0.03928 a 0.04045 y corrigió la conversión out-of-gamut de `oklch`/`oklab`. Los tokens Tailwind v4
de CryptoDuels son oklch: el veredicto de `color-contrast` puede cambiar entre versiones de axe
aunque el CSS no cambie. **Re-verificar CTAs y acentos AA en cada bump de axe** — el gate
`apps/web/e2e/accessibility.spec.ts` lo detecta.

axe-core 4.14.0 mejoro aún más `color-contrast`: ahora maneja correctamente `none` y exponentes
en cadenas de color, reduciendo falsos positivos. Source: https://github.com/dequelabs/axe-core/releases/tag/v4.14.0

axe-core 4.14.1 coloca correctamente los elementos `position: absolute`/`fixed` al decidir que tapa
que: el veredicto de `color-contrast` **y** `target-size` puede moverse en cualquier direccion sin
tocar una linea de CSS. Los overlays de las cards de duelo (badge de tier, `absolute` sobre el
avatar) son justo ese caso — re-correr `accessibility.spec.ts` tras el bump antes de tocar tokens.
Source: https://github.com/dequelabs/axe-core/releases/tag/v4.14.1

No depender solo del color: combinar color + icono + texto:
```tsx
<div className="flex items-center gap-2 text-emerald-400">
  <Trophy aria-hidden="true" weight="light" />
  <span>Victoria — +{prize} USDC</span>
</div>
```

### Operable

**Keyboard accessible (2.1)**: todos los flujos CryptoDuels deben ser operables con teclado.
Usar `<button>` nativo — NUNCA `<div onClick>` para elementos interactivos.

**Focus management en game flows**: mover foco al resultado al renderizar. Ver [A11Y-PATTERNS.md#modal-focus-trap](references/A11Y-PATTERNS.md#modal-focus-trap).

**Focus visible (2.4.7)** — ver fix de contraste en sección shadcn/ui arriba.

**Focus not obscured (2.4.11)** — *Minimum, AA* (nuevo WCAG 2.2): el foco del teclado debe ser
parcialmente visible. El elemento enfocado NO puede quedar completamente cubierto por otros elementos.
```css
:focus { scroll-margin-top: 80px; scroll-margin-bottom: 60px; }
:focus { position: relative; z-index: 1; } /* asegura que no sea cubierto por sibling */
:target { scroll-margin-top: 80px; }
```

**Focus appearance (2.4.13)** — *Enhanced, AAA*: el indicador de foco debe tener ≥ 2px de grosor
y contraste ≥ 3:1 contra el fondo. Ya cubierto por el `:focus-visible` ring-2 fix en globals.css.

**Skip link (2.4.1)**: ver [A11Y-PATTERNS.md#skip-link-tailwind-v4](references/A11Y-PATTERNS.md#skip-link-tailwind-v4). Patrón: `sr-only` link que se vuelve visible en focus, apuntando a `#main-content`.

**Target size (2.5.8)** — *Minimum, AA* (nuevo WCAG 2.2): objetivos de entrada deben ser ≥ 24×24 CSS px.
CryptoDuels es mobile-first (PWA) → 44px estándar:
```tsx
<button className="min-h-11 min-w-11 inline-flex items-center justify-center">
  {/* 44px = min-h-11 en Tailwind (11 × 4px) */}
</button>
```

axe-core 4.14.0 ignora enlaces solapados con el mismo destino en `target-size` — si dos elementos
se superponen pero ambos navegan al mismo destino, el checker no los reporta como fallidos. Utiles
para iconos de action overlay en cards de duelo (ej: hover overlay con mismo link). Source: https://github.com/dequelabs/axe-core/releases/tag/v4.14.0

axe-core 4.14.1 anade `meta-viewport-scale`: reporta `user-scalable` y `maximum-scale` invalidos.
El `viewport` de `apps/web/app/layout.tsx` no declara ninguno de los dos (solo `width`, `initialScale`,
`viewportFit: 'cover'`), que es lo correcto: `maximum-scale=1` o `user-scalable=no` son fallo de
WCAG 1.4.4 y ahora el gate e2e los caza solo. Source: https://github.com/dequelabs/axe-core/releases/tag/v4.14.1

**Dragging alternatives (2.5.7)** — *Minimum, AA* (nuevo WCAG 2.2): cualquier funcionalidad de drag
tiene una alternativa de un solo puntero (tap/click/arrow keys). Aplica a juegos de cartas, sliders,
cualquier mechanic drag-based.

### Understandable

**Page language (3.1.1)**: `lang="es"` en `<html>`. Términos blockchain en inglés → `lang="en"`.

**Wallet auth (3.3.8 Accessible Authentication (Minimum))**: SIWE = firma de wallet, no test
cognitivo → satisface WCAG 3.3.8.
Anunciar el prompt de firma:
```tsx
<div role="status" aria-live="polite">
  Firma el mensaje en tu wallet para iniciar sesion.
</div>
```

**Error handling**: `useId` + `aria-invalid` + `aria-describedby` + foco al primer error en submit.
Ver [A11Y-PATTERNS.md#error-handling](references/A11Y-PATTERNS.md#error-handling-react-19--useid).

**Redundant entry (3.3.7)**: pre-rellenar datos previamente introducidos cuando sea posible
(importe de depósito reciente, dirección de wallet ya conectada).

**Consistent help (3.2.6)**: si hay mecanismo de ayuda (FAQ, chat, contacto) repetido en múltiples
páginas, debe aparecer en la misma posición relativa en todas ellas.

### Robust

**Live regions** (SC 4.1.3 Status Messages): ver [gaming-live-regions-a11y.md](references/gaming-live-regions-a11y.md) para tabla completa, aria-atomic, timing gotchas y ejemplos para game flows.
