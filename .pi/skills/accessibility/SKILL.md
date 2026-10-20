---
name: accessibility
description: Audit and improve web accessibility following WCAG 2.2 guidelines for CryptoDuels. Use when asked to "improve accessibility", "a11y audit", "WCAG compliance", "screen reader support", "keyboard navigation", "make accessible", or working on game UI, wallet flows, or duel screens.
license: MIT
metadata:
  author: web-quality-skills (adapted for CryptoDuels)
  version: "2.7"
  stack: Next.js 16.3, React 19.3.0, Tailwind v4, shadcn/ui (Base UI v4+ / Radix fallback), motion 13, Playwright 1.63
  updated: "2026-10-13"
  wcag_baseline: "WCAG 2.2 — REC 12 Dec 2024; ISO/IEC 40500:2025; ISO/IEC 40500:2026 expected late 2026"
  wcag3_watch: "WCAG 3.0 Working Draft + Explainer March 2026 (no adoptable yet — final ~2028-2030; WCAG 2 no se deprecara hasta anos despues de WCAG 3)"
  aria_watch: "WAI-ARIA 1.3 Working Draft (4 Jun 2026)"
  axe_watch: "axe-core / @axe-core/playwright 4.14.0 (2026-10-05) — repo pin ^4.14.0 en apps/web"
scope: frontend
auto_invoke:
  - "Use when asked to \"improve accessibility\", \"a11y audit\", \"WCAG compliance\", \"screen reader support\", \"keyboard navigation\", \"make accessible\", or working on game UI, wallet flows, or duel screens"
---

# Accessibility (a11y) — CryptoDuels

Comprehensive accessibility guidelines based on WCAG 2.2, adapted for CryptoDuels: a real-time P2P
gaming platform built with Next.js 16.3, React 19, Tailwind CSS v4, shadcn/ui (Base UI default from
v4, Radix primitives for complex widgets), motion 13 (formerly Framer Motion), and Playwright 1.63.
Target: WCAG 2.2 AA compliance.

**Standards baseline (2026)**:
- WCAG 2.2 (REC 12 Dec 2024, errata aplicada) — formalmente **ISO/IEC 40500:2025** (ISO/IEC 40500:2026 esperada late 2026). SC **4.1.1 Parsing fue removida** en 2.2. EN 301 549:2026 ahora referencia **directamente WCAG 2.2** (antes decia "en proceso de actualización a WCAG 2.2; hoy referencia WCAG 2.1"). Source: https://www.w3.org/WAI/standards-guidelines/wcag/
- ARIA 1.2 (stable) + ARIA 1.3 **Working Draft (4 Jun 2026)** — adopcion selectiva donde AT support existe. Source: https://www.w3.org/TR/wai-aria-1.3/
- WCAG 2.2 REC estable — SC 2.5.8 Target Size eligio 24px como minimo (no 44px); ver [WCAG issue #5402](https://github.com/w3c/wcag/issues/5402). CryptoDuels usa 44px como estandar mobile-first (paw-friendly), que cubre el minimo de 24px.
- axe-core 4.14.0 (2026-10-05) como version de referencia del toolchain de tests (repo: `@axe-core/playwright ^4.14.0`)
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

El Working Draft + Explainer de marzo 2026 (timeline abril 2026) renombró "outcomes" →
"requirements" (174 ítems) y "Foundational" → "Core Requirements". El modelo de conformidad
cambió: ya no usa Bronze/Silver/Gold, sino **Reporting Tiers (Tier 1-6)** con tags
(Physical harm, Risk, Barrier, Friction). **No adoptable aún** — ningún regulador lo
exige, y WCAG 2 no será deprecado hasta años después de la publicación de WCAG 3. Todo lo que se
haga en WCAG 2.2 AA rollforward automáticamente.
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

### React 19/19.2: useId, Activity y useEffectEvent para a11y

**useId**: Siempre usar para conectar atributos ARIA. Nunca hardcodear IDs. Ver [A11Y-PATTERNS.md#form-labels](references/A11Y-PATTERNS.md#form-labels) para ejemplo completo con Label + Input + error handling.

**Activity (React 19.2)**: Renderiza "background activity" con `display: none` manteniendo estado y limpiando Effects. Para a11y: `display: none` ESPOSE elementos al accessibility tree de forma diferente a `aria-hidden="true"` — los elementos ocultos con Activity SÍ permanecen en el DOM (y por tanto en el accessibility tree) pero NO son percebibles visualmente. Esto es adecuado para:
- Juegos que guardan estado de turno mientras el jugador navega a otra página
- Live regions en background que NO deben anunciar hasta que vuelvan a foreground

NO usar Activity para:
- Elementos que deberían estar completamente del DOM (ej: modales cerrados completamente)
- Contenido que AT needs para anunciar (usar `aria-hidden="true"` + remover del DOM en su lugar)

Source: https://react.dev/reference/react/Activity

**useEffectEvent (React 19.2)**: Extrae lógica no-reactive de Effects en funciones reutilizables. Para a11y: útil cuando se necesita ejecutar limpieza de foco a11y (`focus()` en elementos, eliminar `aria-live` temporales) como reacción a eventos de UI sin recrear effects. Ver [React useEffectEvent docs](https://react.dev/reference/react/useEffectEvent).

**View Transition (React 19.2)**: Anima elementos actualizados dentro de un Transition. Para a11y: **respetar `prefers-reduced-motion`** — las view transitions pueden causar motion sickness. Envolver en:
```tsx
if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
// aplicar view transition
```
Source: https://react.dev/reference/react/ViewTransition

### Next.js 16 — security patch 16.3.6 (CRÍTICO)

**2026-09-22: GHSA-vcvr-r3jv-pc5j — RCE en `next/og ImageResponse`**.

Vulnerable: todas las versiones `>= 16.0.0 < 16.3.6`. El endpoint `next/og` (Next.js Image Response, usado para OG images generadas con `next/font` y `next/og`) permite Remote Code Execution mediante una cadena de deserialización en los parámetros de la URL.

**Impacto CryptoDuels**: si se usa `next/og` para generar OG images (recomendado para social sharing), **actualizar inmediatamente**. Verificar con `npx next@16.3.6` o equivalente. Source: https://github.com/vercel/next.js/releases/tag/v16.3.6

**Acción a11y**: Ninguna directa, pero asegurarse de que las OG images generadas (`og:image` meta tags) sigan siendo accesibles: incluir texto alternativo visible en la imagen OG o usar `og:description` complementario.

### Next.js 16: metadata, lang, viewport

```tsx
// app/layout.tsx
export const metadata = { title: 'CryptoDuels — Duelos P2P en Ronin' }
export const viewport = { width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{/* iOS Safari: SIEMPRE min-h-[100dvh], NUNCA h-screen */}{children}</body>
    </html>
  )
}
```

**Gotcha iOS Safari — `min-h-[100dvh]` obligatorio**: `h-screen` usa `100vh` que en iOS Safari
incluye la barra de navegación del browser → el contenido queda cortado y las zonas de tap/focus
quedan inaccesibles bajo la barra. Esto viola WCAG 2.1.1 (Keyboard) y 2.5.8 (Target Size) en móvil.
Usar siempre `min-h-[100dvh]` para layouts full-height.

### Next.js 16 — cambios relevantes para a11y

**`cacheComponents` (PPR)**: Al habilitar PPR con `cacheComponents: true`, los componentes cacheados se reutilizan entre navegación. **Gotcha a11y**: si un componente tiene `aria-live` dinámico, las transiciones entre páginas deben preservar el anuncio de estado. Los `role="status"` en componentes cacheados deben tener `aria-live` definido en el layout, no en el componente cacheado, para que los voice readers no pierdan anuncios durante Navegación SPA.

**`proxy.ts` reemplaza `middleware.ts`**: La migración de `middleware.ts` a `proxy.ts` no cambia a11y, pero CSP nonce debe generarse por-request en `proxy.ts` tal como estaba documentado. Source: [Next.js 16 upgrade guide](https://nextjs.org/docs/app/building-your-application/upgrading/version-16).

**`next lint` eliminado**: Next.js 16 ya no incluye `next lint` — usar Biome (`biome check --only=a11y`) u ESLint flat config directamente como primary lint tool para reglas a11y. Source: [Next.js 16 removals](https://nextjs.org/docs/app/building-your-application/upgrading/version-16#next-lint-command).

**`scrollBehavior` override removed**: Next.js 16 ya no overridea `scroll-behavior` durante SPA navigation — si se tiene `scroll-behavior: smooth` global, la navegación entre páginas usa smooth scroll por defecto. Para usuarios de screen reader que navegan con atajos de teclado, esto puede causar scroll lento entre páginas. Si se prioriza teclado/sr y se quiere el comportamiento previo (auto scroll instantáneo en navigation), usar `<html data-scroll-behavior="smooth">` para re-activar el override de Next.js que hace scroll instantáneo durante navegación. Source: [Next.js 16 scroll behavior](https://nextjs.org/docs/app/building-your-application/upgrading/version-16#scroll-behavior-override).

### Tailwind v4 accessibility utilities

| Utility | Propósito | Uso en CryptoDuels |
|---------|----------|--------------------|
| `sr-only` | Visualmente oculto, accesible a AT | Botones icon-only (Phosphor) |
| `focus:not-sr-only` | Restaura visibilidad en focus | Skip links |
| `focus-visible:ring-2` | Focus ring solo con teclado | Todos los interactivos |
| `outline-hidden` | Oculta outline, preserva forced-colors (v4) | Estilos focus custom |
| `motion-reduce:*` | Respeta `prefers-reduced-motion` | Animaciones de duelo |
| `forced-colors:*` | Windows High Contrast | Tokens, bordes |
| `forced-color-adjust` | Control forced-colors (v4.2+) | Auto-adjust de backgrounds en HC Mode |
| `0` / `0.0` | Zero spacing (v4.3.3+) | Elimina `px-0` → `px-0` iguala a `px-0.0` en tokens |

**Tailwind v4 breaking change**: `outline-none` ya NO preserva outline en forced-colors.
Usar `outline-hidden` para ocultar el outline de forma accesible.

### Tailwind v4.3.3 — features nuevas (set 2026)

| Feature | Detalle | Impacto a11y |
|---------|---------|-------------|
| CSS nesting sin Lightning CSS | `@layer` puede contener CSS nesting nativo | Estilos focus/custom más legibles, menos CSS inline |
| `0` spacing value | `m-0`, `p-0`, `gap-0` equivalentes sin `.0` | No afecta a11y directamente |
| Achromatic OKLCH fix | OKLCH achromatic colors ahora bienamente renderizados | Mejora contraste perceptual en tokens |
| **`@container-size` / `@container-type`** | `size-*` utilities (width/height) + `container-type-*` | Layout a11y: contenedores de resize no bloquean scroll |
| **`scrollbar-*`** | `scrollbar-w-*`, `scrollbar-track-*`, `scrollbar-thumb-*` | Scrollbar accesible: no ocultar con `scrollbar-hide` en contenido largo |
| **`zoom-*`** | `zoom-100`, `zoom-out`, `zoom-in`, `zoom-reset` | **No usar** para cambiar tamaño de texto — usar `text-*` para respetar `prefers-reduced-motion` y zoom del UA |
| **`tab-*`** | `tab-auto`, `tab-1`, `tab-2`, `tab-4` | Control de tabulacion — útil para forms a11y con order lógico |

### Tailwind v4 — logical properties (start-/end-* deprecated)

Tailwind v4.3.3+ deprecates `start-*`, `end-*`, `ms-*`, `me-*`, `ps-*`, `pe-*` shorthands.
Migrate to directional (LTR/RTL-aware) equivalents:

| Deprecated | Migrate to | Impacto a11y |
|------------|------------|-------------|
| `start-*` | `inset-s-*` | `top`/`left` logical — required para RTL |
| `end-*` | `inset-e-*` | `bottom`/`right` logical — required para RTL |
| `ms-*` / `me-*` | `pbs-*` / `pbe-*` | padding start/end — required para RTL |
| `ps-*` / `pe-*` | `pbs-*` / `pbe-*` | padding start/end — required para RTL |
| `inline-*` | `inline-*` | inline margin/padding — logical, RTL-safe |
| `block-*` | `block-*` | block margin/padding — logical, RTL-safe |

**Importancia para a11y**: RTL locales (ar, fa, he, ps, ur) — CryptoDuels tiene `lang="ar"` en
layouts arabs. Propiedades `start-*`/`end-*` NO se invierten automaticamente en RTL. El focus
indicator, skip link, y modal positioning pueden quedar invertidos y fuera del viewport.

**Ejemplo**: `start-4 me-2` debe reemplazarse por `inset-s-4 pbe-2`.

> **Nota**: GSAP 3.15.0 introduce `easeReverse` como reemplazo oficial del deprecated
> `yoyoEase`. Ver sección Framer Motion/GSAP abajo.

### GSAP 3.15.0 — yoyoEase → easeReverse

GSAP 3.15.0 deprecates `yoyoEase` timeline option. Usar `easeReverse` como funcion alternativa:

```ts
// BEFORE (deprecated)
gsap.timeline({ yoyoEase: true })

// AFTER (3.15.0+)
gsap.timeline({ ease: "power1.inOut" }).to(...)
// o para animaciones GSAP en React:
useGSAP(() => {
  const tl = gsap.timeline()
  tl.to(el, { duration: 1, x: 100, ease: "power2.inOut" })
    .to(el, { duration: 1, x: 0, ease: "power2.out" }) // easeReverse equiv
}, [])
```

Para landing page GSAP en CryptoDuels, usar `gsap.matchMedia()` con `prefers-reduced-motion`
(ya documentado arriba en la tabla de animaciones).

### shadcn/ui v4: Base UI default + Radix fallback

shadcn/ui v4 (Aug 2026+) usa **Base UI** como motor de componentes default (era Radix UI antes de v4).
Base UI expone la misma semantica WAI-ARIA pero con implementación propia — el nivel de accesibilidad
es equivalente siempre que se usen los props `aria-*` correctamente.

**Excepciones donde Radix sigue siendo default en shadcn v4**:
- **Dialog/AlertDialog/Select**: Radix (mejor focus trapping, mejor AT support)
- **DropdownMenu/Tabs**: Radix (más probado con AT)
- **Toast**: Base UI (añadido en v4.14.1)
- **Questionnaire**: Base UI (añadido en v4.19.0) — multi-step form con keyboard nav nativa

**Responsabilidad del desarrollador** (Base UI / Radix NO cubren): `aria-label` / `aria-labelledby`, HTML semántico, orden de lectura lógico, error messages y validation states. Ver [A11Y-PATTERNS.md#modal-focus-trap](references/A11Y-PATTERNS.md#modal-focus-trap) para el patrón completo.

#### Bug activo: focus-visible ring shadcn por defecto falla contraste

shadcn usa `focus-visible:ring-1 ring-ring/50` en sus temas por defecto. Esto falla el ratio 3:1
de contraste non-text (WCAG 1.4.11). **Fijar en `globals.css`**:

```css
:focus-visible {
  @apply ring-2 ring-primary ring-offset-2 ring-offset-background outline-hidden;
}
```

#### Bug conocido: Radix Select + portaled layout (issue #10074, marzo 2026)

`SelectContent` usa Portal → `aria-hidden` se aplica a todo el árbol DOM incluyendo el
`SelectTrigger` antes de que el foco se mueva. Viola WAI-ARIA spec.

**Workaround**: si el flujo lo permite, usar `DropdownMenu` con `modal={false}` en lugar de
`Select`. `DropdownMenu` expone `modal` prop; `Select` no tiene escape hatch aún. Afecta
especialmente a Select dentro de layouts complejos (dentro de Dialog, etc.).

**Estado Radix**: la velocidad de actualización bajó tras la adquisición por WorkOS (mid-2026).
No esperar fix rápido — planificar workarounds propios para componentes afectados.

#### Combobox shadcn: 3 fallos WCAG 4.1.2 en composición default

shadcn Combobox = Popover + Command. La composición default del docs carece de:
- `aria-haspopup="listbox"` en el trigger
- `aria-expanded` que alterne al abrir/cerrar
- `aria-controls` que enlace trigger con listbox

Añadir estos tres manualmente siempre que se use el patrón Combobox.

### shadcn/ui Questionnaire (v4.19.0) — a11y para formularios multi-paso

El componente `Questionnaire` añadido en shadcn v4.19.0 es un form multi-step con keyboard navigation
nativa. Para a11y:

- **Step indicator**: debe tener `role="tablist"` con cada step como `role="tab"` y
  `aria-selected` — los screen readers navegan por steps como landmarks.
- **Progress**: usar `aria-valuenow` / `aria-valuemin` / `aria-valuemax` o `aria-current="step"`
  en el step actual.
- **Validation**: errores en cada step se deben anunciar con `aria-live="assertive"` y foco
  automático al primer campo inválido (WCAG 3.3.1).
- **Keyboard**: Tab/Shift+Tab navegan dentro del step activo; Enter/Space avanzan step.
  Escape cancela sin guardar.
- **WCAG 3.3.7 (Redundant Entry)**: Questionnaire pre-rellena respuestas de steps anteriores
  cuando se edita un paso — cumple esta nueva de WCAG 2.2.

Source: [shadcn/ui v4.19.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.19.0)

### Phosphor Icons — reglas de uso

Ver patrones completos en [A11Y-PATTERNS.md](references/A11Y-PATTERNS.md#phosphor-icons).

**Phosphor Icons v2.1.8+ deprecation — usar `*Icon` suffix**:

Phosphor Icons v2.1.8+ deprecates component names without the `Icon` suffix (e.g. `Search` → `SearchIcon`).
All components now require the `Icon` suffix:

```tsx
// BEFORE (deprecated in v2.1.8+, will break in v3)
import { Search, Trophy } from '@phosphor-icons/react'

// AFTER (v2.1.8+ stable, required for v3 migration)
import { SearchIcon, TrophyIcon } from '@phosphor-icons/react'
```

**Impacto a11y**: Los imports sin `Icon` suffix siguen funcionando temporalmente pero generan
warnings de consola. En v3 (cuando se lance) los imports cortos seran eliminados completamente,
lo que causaria build failures y iconos rotos (sin `aria-hidden` ni `aria-label`).

Regla rápida:
- Icono decorativo (junto a texto): `aria-hidden="true"`
- Icono funcional (único contenido del botón): `aria-label` en el `<button>` + `aria-hidden="true"` en el icono
- Icono con texto `sr-only`: patrón alternativo equivalente

### ARIA 1.3 — adopción selectiva

Default: ARIA 1.2 en todo código de producción. Adoptar 1.3 solo cuando AT support verificado.
Estado: **W3C Working Draft publicado 4 Jun 2026** (no solo Editor's Draft — el estatuto formal
cambió). Source: https://www.w3.org/TR/wai-aria-1.3/

Cambios relevantes del Working Draft:

- **API `ariaNotify` (nueva)**: WCG ya la lista como técnica SUFFICIENT **ARIA27** "Using
  ariaNotify to convey the status of a progress bar" para **SC 4.1.3 Status Messages (AA)**.
  CryptoDuels: los live regions de duelo/VRF (matchmaking, countdown, resultado) son el caso de
  uso directo cuando el AT soporte la API.
  Source: https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html
- **Roles `sectionheader` / `sectionfooter`**: nuevos en 1.3 (semántica de header/footer a nivel
  de sección). axe-core 4.13.0 / 4.14.0 ya los reconoce.
  Source: https://github.com/dequelabs/axe-core/releases/tag/v4.13.0
- **`aria-hidden="true"` prohibido en el document root**: no ocultar el documento completo a AT.
- **`aria-errormessage`** → pasa a IDREF list (multi-valued, antes single IDREF).
  Source: https://w3c.github.io/aria/#1802
- **`role="presentation"` vs `role="generic"`** → diferenciacion de AT exposure:
  `presentation` = no expuesto a AT, `generic` = expuesto con semantica genérica.
  Source: https://w3c.github.io/aria/#1959
- **`aria-atomic`**: el WD NO elimina su default — la claim "ya no tiene default" no aparece en el
  spec (corregido en v2.5). Declararlo explícito en live regions sigue siendo **buena práctica**
  de predicibilidad, no un requisito nuevo.

> **Aclaración (error corregido en v2.5)**: "Name From" (§5.2.8) **no** es un atributo nuevo que
> reemplace `aria-label`/`aria-labelledby`. Es una característica del **role model** de cada rol
> (valores `author`, `contents`, `prohibited`) que describe de dónde puede derivarse el nombre
> accesible. No existe migración `nameFrom` que planificar ni regla de "no mezclar".
> Source: https://www.w3.org/TR/wai-aria-1.3/#namefrom

**`ARIANotifyMixin` (nuevo en 1.3)**: IDL mixin que se aplica a `Element`, `Document` y `ShadowRoot`.
  Proporciona `ariaNotify(announcement, options)` con `AriaNotifyPriority` (`normal` | `high`) y
  `AriaNotificationOptions`. Integrada con **Permissions Policy** para control del navegador sobre
  cuándo las notificaciones de accesibilidad se ejecutan sin bloqueo. Source: [ARIA 1.3 §10.2](https://w3c.github.io/aria/#ARIANotifyMixin)

**CryptoDuels impact**: cambios de estado en live regions trigger por el usuario (ej: click en
  "confirmar apuesta") pueden ser ignorados por el UA. `ariaNotify()` es la vía futura para forzar
  announcement sin depender de heurísticas de live regions — monitorizar soporte real en AT antes
  de adoptar en producción.

Adopción activa:

| ARIA 1.3 | Adoptar ahora? | Caso CryptoDuels |
|----------|----------------|-----------------|
| `aria-description` | Sí — fallback graceful | Contexto en botones deposit/withdraw |
| `aria-braillelabel` | Sí — solo braille reader | "+5 USDC" compacto en braille |
| `aria-brailleDescription` | Sí — solo braille reader | Descripcion extendida en flujos deposit/withdraw |
| `aria-details` (multiple IDREFs) | Sí — amplio soporte | Enlazar reglas + historial a resultado |
| `aria-level` (1-6, restringido) | Opcional | Niveles de nested game instructions |
| `role="mark"` | Opcional | Highlight movimiento ganador |
| `aria-actions` | No en producción | Ojo: axe-core 4.14.0 **ya lo valida**, así que CI no lo marcará como inválido aunque el AT support siga siendo residual (Safari TP). Fuente: https://github.com/dequelabs/axe-core/releases/tag/v4.14.0 |
| `ariaNotify` / `ARIANotifyMixin` | No aún | Técnica ARIA27 sufficient sobre el papel; esperar soporte real en AT — **axe-core 4.14.0 NO la valida aún**; no esperar en 4.15.x |

Reglas:
- Nunca reemplazar `aria-describedby` con `aria-description` — usar ambos (aditivo).
- `role="presentation"` ≠ `role="generic"` — `presentation` no expone a AT, `generic` si expone semantica genérica.
- `aria-errormessage` puede listar multiples IDs separados por espacio (IDREF list).
- Declarar `aria-atomic` explícito en live regions: buena práctica, no requisito de ARIA 1.3.
- No hay atributo `nameFrom` que adoptar — es una característica del role model, no del markup.

---

### Playwright 1.63 — features a11y-testing

Playwright 1.63 (package.json: `^1.63.0`) introduce cambios relevantes para a11y e2e:

| Feature | Utilidad a11y | Uso en CryptoDuels |
|---------|--------------|--------------------|
| **AbortSignal** | Timeout-safe para `page.waitFor*` — previene hangs infinitos si el AT no responde | `page.waitForSelector(..., { signal: AbortSignal.timeout(5000) })` en e2e de WCAG |
| **isolated retries** | Cada assertion retry en su propio contexto — previene cascada de fallos | Estabiliza `accessibility.spec.ts` al reintentar solo assertions a11y específicas |
| **`locator.isVisible()` / `toBeVisible()`** | Verifica que el elemento sea visible y accesible al AT/usuario antes de interactuar | Pre-condición antes de `click()` en elementos focusable — `await expect(loc).toBeVisible()` |
| **`waitForFunction`** | Evalua funciones arbitrarias en el navegador — útil para verificar AT state | `page.waitForFunction(() => document.activeElement?.getAttribute('aria-expanded') === 'true')` |
| **aria traces** | Captura el accessibility tree en screenshots/traces para debugging | `trace: 'on-first-failure'` en config — debugging de `role="status"` announcements |
| **`scroll: 'none'` (opción de `page.goto`)** | Deshabilita scroll programático en navigation — útil para tests de focus | `page.goto(url, { scroll: false })` al entrar en game flows para verificar focus immediately |
| **WebP screenshots** | Capturas optimizadas — menos overhead en CI | Aceptado en CI report de e2e a11y (diferencia visual conservada) |

**Patrón recomendado para a11y e2e con Playwright 1.63**:

```ts
// accessibility.spec.ts — patrón Playwright 1.63
import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('landing — WCAG 2.2 AA', async ({ page }) => {
  // scroll:none: no auto-scroll, verifica foco inmediatamente
  await page.goto('/', { scroll: false })
  // visibilidad antes de interactuar (locator.visible / expect toBeVisible)
  const primaryBtn = page.locator('role=button[name="Depositar USDC"]').first()
  await expect(primaryBtn).toBeVisible()
  // Axe scan con reducedMotion (ya documentado)
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(results.violations).toEqual([])
})
```

Source: [Playwright 1.63.0 release](https://github.com/microsoft/playwright/releases/tag/v1.63.0) + repo patterns en `.pi/skills/playwright-best-practices/references/`.

> **Nota (v2.7)**: la regla `label-content-name-mismatch` de axe-core 4.14.0 puede detectar
> falsos positivos en labels de formularios que combinan iconos Phosphor + texto en es-ES.
> El checker compara el nombre accesible calculado vs el contenido visual; cuando un
> `<label>` contiene un icono decorativo con `aria-hidden` dentro de un texto en español,
> el nombre puede no coincidir exactamente con el contenido visible. Patrón recomendado:
> usar `aria-label` o `aria-labelledby` explícito en el `<label>` para asegurar
> coincidencia. Source: https://github.com/dequelabs/axe-core/releases/tag/v4.14.0

> **Nota**: Las features `AbortSignal`, `isolated retries`, `waitForFunction`, `aria traces`, y
> `scroll:none` están documentadas en detalle en la skill `playwright-best-practices`
> (`.pi/skills/playwright-best-practices/references/`). Esta sección las resume solo para las
> que tienen impacto directo en a11y testing.

---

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
Si un token tiene contraste insuficiente → fix en `globals.css`, nunca valor arbitrario.

**Gotcha axe ≥ 4.11.1 — tokens oklch**: axe-core 4.11.1 subió el umbral de luminancia relativa de
0.03928 a 0.04045 y corrigió la conversión out-of-gamut de `oklch`/`oklab`. Los tokens Tailwind v4
de CryptoDuels son oklch: el veredicto de `color-contrast` puede cambiar entre versiones de axe
aunque el CSS no cambie. **Re-verificar CTAs y acentos AA en cada bump de axe** — el gate
`apps/web/e2e/accessibility.spec.ts` lo detecta.

axe-core 4.14.0 mejoro aún más `color-contrast`: ahora maneja correctamente `none` y exponentes
en cadenas de color, reduciendo falsos positivos. Source: https://github.com/dequelabs/axe-core/releases/tag/v4.14.0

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
