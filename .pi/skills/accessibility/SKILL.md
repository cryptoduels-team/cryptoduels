---
name: accessibility
description: Audit and improve web accessibility following WCAG 2.2 guidelines for CryptoDuels. Use when asked to "improve accessibility", "a11y audit", "WCAG compliance", "screen reader support", "keyboard navigation", "make accessible", or working on game UI, wallet flows, or duel screens.
license: MIT
metadata:
  author: web-quality-skills (adapted for CryptoDuels)
  version: "2.5"
  stack: Next.js 16.3, React 19.2.8, Tailwind v4.2.4, shadcn/ui (Base UI v4+ / Radix fallback), motion 13
  updated: "2026-09-01"
  wcag_baseline: "WCAG 2.2 — REC 12 Dec 2024; ISO/IEC 40500:2025; ISO/IEC 40500:2026 expected late 2026"
  wcag3_watch: "WCAG 3.0 Working Draft + Explainer March 2026 (no adoptable yet — final ~2028-2030; WCAG 2 no se deprecara hasta anos despues de WCAG 3)"
  aria_watch: "WAI-ARIA 1.3 Working Draft (4 Jun 2026)"
  axe_watch: "axe-core / @axe-core/playwright 4.13.0 (Aug 2026) — repo pin ^4.13.0 en apps/web"
scope: frontend
auto_invoke:
  - "Use when asked to \"improve accessibility\", \"a11y audit\", \"WCAG compliance\", \"screen reader support\", \"keyboard navigation\", \"make accessible\", or working on game UI, wallet flows, or duel screens"
---

# Accessibility (a11y) — CryptoDuels

Comprehensive accessibility guidelines based on WCAG 2.2, adapted for CryptoDuels: a real-time P2P
gaming platform built with Next.js 16.3, React 19, Tailwind CSS v4, shadcn/ui (Base UI default from
v4, Radix primitives for complex widgets), motion 13 (formerly Framer Motion), and Playwright 1.62.
Target: WCAG 2.2 AA compliance.

**Standards baseline (2026)**:
- WCAG 2.2 (REC 12 Dec 2024, errata aplicada) — formalmente **ISO/IEC 40500:2025** (ISO/IEC 40500:2026 esperada late 2026). SC **4.1.1 Parsing fue removida** en 2.2. EN 301 549 aun referencia WCAG 2.1. Source: https://www.w3.org/WAI/standards-guidelines/wcag/
- ARIA 1.2 (stable) + ARIA 1.3 **Working Draft (4 Jun 2026)** — adopcion selectiva donde AT support existe. Source: https://www.w3.org/TR/wai-aria-1.3/
- axe-core 4.13.0 (Aug 2026) como version de referencia del toolchain de tests (repo: `@axe-core/playwright ^4.13.0`)
- NVDA 2025 + JAWS 2025 + VoiceOver iOS 26 / macOS Tahoe 26 como test matrix principal
- EAA 2025 (EU): deadline June 28 2025 ya pasó — ver sección EAA más abajo

---

## Compliance legal vigente

### EAA (European Accessibility Act) — si CryptoDuels opera en la UE

El EAA (Directiva EU 2019/882) exige accesibilidad para servicios digitales consumer-facing vendidos
en la UE. **Deadline June 28 2025 ya pasó** — enforcement se intensifica en 2026.

| Aspecto | Detalle |
|---------|---------|
| Estándar técnico | EN 301 549 (en proceso de actualización a WCAG 2.2; hoy referencia WCAG 2.1 AA) |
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
cambia a Bronze/Silver/Gold (Bronze ≈ WCAG 2.2 AA). **No adoptable aún** — ningún regulador lo
exige, y WCAG 2 no será deprecado hasta años después de la publicación de WCAG 3. Todo lo que se
haga en WCAG 2.2 AA rollforward automáticamente a Bronze.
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

**Tailwind v4 breaking change**: `outline-none` ya NO preserva outline en forced-colors.
Usar `outline-hidden` para ocultar el outline de forma accesible.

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
  de sección). axe-core 4.13.0 ya los reconoce.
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
| `aria-actions` | No en producción | Ojo: axe-core 4.13.0 **ya lo valida**, así que CI no lo marcará como inválido aunque el AT support siga siendo residual (Safari TP). Fuente: https://github.com/dequelabs/axe-core/releases/tag/v4.13.0 |
| `ariaNotify` / `ARIANotifyMixin` | No aún | Técnica ARIA27 sufficient sobre el papel; esperar soporte real en AT |

Reglas:
- Nunca reemplazar `aria-describedby` con `aria-description` — usar ambos (aditivo).
- `role="presentation"` ≠ `role="generic"` — `presentation` no expone a AT, `generic` si expone semantica genérica.
- `aria-errormessage` puede listar multiples IDs separados por espacio (IDREF list).
- Declarar `aria-atomic` explícito en live regions: buena práctica, no requisito de ARIA 1.3.
- No hay atributo `nameFrom` que adoptar — es una característica del role model, no del markup.

---

## Framer Motion: accessible animations

> Patrón completo: [references/A11Y-PATTERNS.md#framer-motion-reduced-motion-patterns](references/A11Y-PATTERNS.md#framer-motion-reduced-motion-patterns)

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
Source: https://github.com/dequelabs/axe-core/releases/tag/v4.11.1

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

**Live regions para estado del juego — SC 4.1.3 Status Messages (AA)**:

Los mensajes de estado de duelo/matchmaking/VRF/transacciones caen bajo WCAG 2.2 SC 4.1.3: deben
poder determinarse programáticamente vía `role` o propiedades para que el AT los anuncie sin recibir
foco. El failure de referencia es **F103** — "Failure of Success Criterion 4.1.3 due to providing
status messages that cannot be programmatically determined through role or properties". Fuente:
https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html

| Contexto | `aria-live` | Por qué |
|---------|-------------|---------|
| Matchmaking "Buscando oponente..." | `polite` | No urgente |
| Countdown "3... 2... 1..." | `assertive` | Time-critical |
| Resultado duelo VRF | `polite` | Importante, no interrumpe |
| Estado transacción (depositando) | `polite` | Proceso background |
| Error "Fondos insuficientes" | `assertive` | Atención inmediata |
| VRF "Duelo en proceso..." | `polite` | Estado transitorio |

**`aria-atomic` en live regions (buena práctica, no requisito)**: declaradlo explícito en todos los
live regions para announcement predecible. `aria-atomic="true"` = leer whole content al cambiar,
`false` = solo texto nuevo. (La claim de que ARIA 1.3 elimina el default no aparece en el Working
Draft — corregido en v2.5. El propio Understanding de SC 4.1.3 recomienda `aria-atomic` para
modificaciones parciales de texto de estado: https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)

**Gotcha live region timing** (spec ARIA, sección live region announcements): user agents pueden ignorar cambios en live
regions trigger por usuario (ej: cambio de estado tras interaccion con el elemento mismo).
Si el status cambia como resultado de un click/drag del jugador, puede que no se anuncie.
Solution: en live region result-trigger-interaccion, anadir delay minimo (~50ms) o usar `role="alert"`
en lugar de `role="status"` para forzar announcement. Source: https://w3c.github.io/aria/#1939

```tsx
<div role="status" aria-live="polite" aria-atomic="true">
  {status === 'searching' && 'Buscando oponente...'}
  {status === 'found' && 'Oponente encontrado. Preparando duelo...'}
  {status === 'ready' && 'Duelo listo. Comienza en 3 segundos.'}
</div>
```

---

## Gaming-specific a11y patterns

1. **Nunca auto-dismiss resultados** — mantener pantalla win/loss hasta que el usuario actúe
2. **Alternativas de texto para todos los outcomes visuales** — resultado coin, número dados, carta
3. **Anunciar transiciones de estado** — "Tu turno", "Esperando al oponente", "Duelo resuelto"
4. **Sin time pressure en acciones non-gameplay** — firma wallet, confirmación depósito
5. **Sound effects → equivalentes visuales** — icono flash, text label, o haptic
6. **Chess board**: `role="application"` + `aria-label="Tablero de ajedrez"` + `role="status"` para movimientos
7. **Game animations**: todo animado tiene `prefers-reduced-motion` fallback — nunca animar sin alternativa

---

## Screen reader / OS test matrix (2026)

| Platform | AT | Browser | Focus areas |
|----------|----|---------|-------------|
| Windows | NVDA 2025.x | Firefox | SPA focus management, duel result, deposit/withdraw forms |
| Windows | JAWS 2025 | Chrome/Edge | Forms mode en deposit input |
| iOS 26 | VoiceOver | Safari (único) | Touch gestures, Liquid Glass contrast, Accessibility Reader |
| macOS Tahoe | VoiceOver | Safari | Rotor navigation lobby → duel → wallet |
| Android | TalkBack | Chrome | Touch targets ≥ 44px, swipe matchmaking |

**NVDA 2025**: mejoró detección de foco en SPA — NO añadir `aria-live` redundante en el mismo
nodo donde ya hay `useEffect` focus move → NVDA hace doble anuncio.

**iOS 26 Liquid Glass**: UI translúcida de Apple tiene regresiones de contraste para baja visión.
Los tokens `bg-background-subtle` DEBEN mantener ≥ 4.5:1 incluso detrás de superficies translúcidas.
Para resultados de juego y confirmaciones de wallet, usar fondos sólidos explícitos.

---

## Testing

### Automatizado

```bash
# Lighthouse (smoke test rápido)
npx lighthouse https://localhost:3000 --only-categories=accessibility

# axe-core CLI
npx @axe-core/cli https://localhost:3000

# vitest-axe (unit tests — React 19 compatible)
# NOTA: @axe-core/react NO soporta React 18+. Usar vitest-axe.
# NOTA: NO usar happy-dom (bug Node.prototype.isConnected) — usar jsdom o browser mode
pnpm add -D vitest-axe

# Biome 2.5 a11y lint
pnpm exec biome check apps/web --only=a11y
```

**vitest-axe** (patrón recomendado para unit tests):
```ts
import { render } from '@testing-library/react'
import { axe } from 'vitest-axe'
import { DepositDialog } from './DepositDialog'

it('DepositDialog is accessible', async () => {
  const { container } = render(<DepositDialog open onOpenChange={() => {}} />)
  expect(await axe(container)).toHaveNoViolations()
})
```

**axe-core 4.13.0 (Aug 2026) — version de referencia del repo** (`@axe-core/playwright ^4.13.0` en `apps/web`):
- Gate actual en CI: `apps/web/e2e/accessibility.spec.ts` — landing + lobby con tags
  `wcag2a/wcag2aa/wcag21a/wcag21aa` y `page.emulateMedia({ reducedMotion: 'reduce' })` (los
  entrance tweens de GSAP/motion se congelarían a mitad de escaneo sin esto). Extender el gate a
  game/duel/wallet flows (requiere auth SIWE en e2e) es el follow-up natural.
- 4.13.0: **Element Internals** habilitado por defecto, `aria-actions` permitido, roles
  `sectionheader`/`sectionfooter`, 10 falsos positivos cerrados. La release advierte que los
  **números de issue van a cambiar** — no referenciar números de issue de axe en docs propias.
  Source: https://github.com/dequelabs/axe-core/releases/tag/v4.13.0
- `@axe-core/playwright` 4.13.0 (2026-08-11) ya empaqueta axe-core 4.13.0.
  Source: https://github.com/dequelabs/axe-core-npm/releases/tag/v4.13.0
- 4.12.0: regla `landmark-complementary-is-top-level` deprecada + nueva regla `aria-tab-name`;
  4.13.0 deprecia la API interna `fromPrimative`.
  Source: https://github.com/dequelabs/axe-core/releases
- Desde 4.11.1 el cálculo de contraste cambió (umbral 0.04045 + fix oklch/oklab) — ver gotcha en
  Color contrast. Source: https://github.com/dequelabs/axe-core/releases/tag/v4.11.1

Para más patrones de Playwright ver `playwright-best-practices` y `qa-visual` skills.

### Manual checklist

- [ ] **Keyboard**: Tab por flujo completo (connect → deposit → matchmake → play → withdraw)
- [ ] **NVDA + Firefox**: anuncios matchmaking, resultado duelo, estado transacción
- [ ] **VoiceOver iOS 26**: gesture flow, Accessibility Reader en resultados, Liquid Glass contrast
- [ ] **VoiceOver macOS Tahoe**: Rotor — landmarks, headings, links
- [ ] **Zoom**: usable al 200%, sin scroll horizontal a 320px
- [ ] **High Contrast**: Windows HC Mode + iOS Increase Contrast, forced-colors tokens
- [ ] **min-h-[100dvh]**: layouts full-height visibles sin corte en iOS Safari
- [ ] **Reduced motion**: coin flip/dice fade en vez de transform
- [ ] **Focus order**: lógico en duel UI, focus return a trigger tras dialog close
- [ ] **Target size**: ≥ 44px en móvil, ≥ 24px en desktop
- [ ] **Dragging alt (2.5.7)**: drag tiene alternativa tap/click
- [ ] **Focus not obscured (2.4.11)**: sticky header/nav no oculta el elemento enfocado
- [ ] **Focus appearance (2.4.13)**: foco ≥ 2px grosor, contraste ≥ 3:1
- [ ] **Color independence**: win/loss distinguibles sin color (icono + texto)
- [ ] **Combobox ARIA**: trigger tiene `aria-haspopup`, `aria-expanded`, `aria-controls`
- [ ] **shadcn focus ring**: ring-2 con contraste ≥ 3:1
- [ ] **Bump de axe-core**: re-ejecutar `accessibility.spec.ts` y revisar diffs de `color-contrast` en tokens oklch
- [ ] **Live regions SC 4.1.3**: todo mensaje de estado sin foco tiene `role`/`aria-live` (evitar F103)

---

## Common issues por impacto

| Severity | Issue | Fix |
|----------|-------|-----|
| Critical | Inputs de depósito/retirada sin label | `<label htmlFor>` + `useId` |
| Critical | Resultado de duelo no anunciado a AT | `role="status"` + `aria-live="polite"` |
| Critical | Contraste insuficiente en tema oscuro | Fix token en `globals.css` |
| Critical | Focus ring shadcn < 3:1 | Override `:focus-visible` en globals |
| Critical | Keyboard trap en modal wallet connect | Usar Radix Dialog (auto-managed) |
| Serious | Sin `lang="es"` en `<html>` | `<html lang="es">` en layout.tsx |
| Serious | Botones sin texto descriptivo | `aria-label` o `sr-only` text |
| Serious | Animaciones sin reduced-motion | `MotionConfig reducedMotion="user"` |
| Serious | Sin skip link | Ver patrón en sección Operable |
| Moderate | Combobox sin aria-haspopup/expanded | Añadir manualmente los 3 atributos |
| Moderate | Select portaled (Radix bug #10074) | Usar DropdownMenu con modal={false} |
| Moderate | h-screen en layouts iOS | Cambiar a min-h-[100dvh] |
| Moderate | Focus not obscured (2.4.11) | scroll-margin + z-index en :focus |
| Moderate | Focus appearance (2.4.13) | ring-2 con ≥ 2px grosor |
| Moderate | Veredicto `color-contrast` cambia al bump de axe (tokens oklch, umbral ≥ 4.11.1) | Re-verificar CTAs/acentos AA contra la nueva versión |
| Moderate | Mensaje de estado sin `role`/`aria-live` (F103, SC 4.1.3) | `role="status"` o live region en todo cambio sin foco |

---

## References

- [WCAG 2.2 Quick Reference](https://www.w3.org/WAI/WCAG22/quickref/)
- [WCAG 2.2 Errata (W3C)](https://www.w3.org/WAI/WCAG22/errata/)
- [WCAG overview WAI (2.0/2.1/2.2 + WCAG 3)](https://www.w3.org/WAI/standards-guidelines/wcag/)
- [WCAG 3.0 Working Draft + Explainer marzo 2026](https://www.w3.org/WAI/news/2026-03-03/wcag3/)
- [WCAG 3 intro](https://www.w3.org/WAI/standards-guidelines/wcag/wcag3-intro/)
- [WAI-ARIA 1.3 Working Draft (4 Jun 2026)](https://www.w3.org/TR/wai-aria-1.3/)
- [Understanding SC 4.1.3 Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)
- [axe-core releases](https://github.com/dequelabs/axe-core/releases)
- [@axe-core/playwright releases](https://github.com/dequelabs/axe-core-npm/releases)
- [WAI-ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/)
- [EN 301 549 (EAA technical standard)](https://www.etsi.org/deliver/etsi_en/301500_302000/301549/)
- [European Accessibility Act — EU Commission](https://commission.europa.eu/strategy-and-policy/policies/justice-and-fundamental-rights/disability/european-accessibility-act-eaa_en)
- [Radix UI Accessibility Overview](https://www.radix-ui.com/primitives/docs/overview/accessibility)
- [shadcn/ui a11y audit 2026](https://thefrontkit.com/blogs/shadcn-ui-accessibility-audit-2026)
- [Game Accessibility Guidelines](https://gameaccessibilityguidelines.com/)
- [Framer Motion Accessibility](https://motion.dev/docs/react-accessibility)
- [React 19.2 Activity](https://react.dev/reference/react/Activity)
- [React useEffectEvent](https://react.dev/reference/react/useEffectEvent)
- [React ViewTransition](https://react.dev/reference/react/ViewTransition)
- [Next.js 16 scroll behavior override](https://nextjs.org/docs/app/building-your-application/upgrading/version-16#scroll-behavior-override)
- [vitest-axe](https://github.com/chaance/vitest-axe)
- [Apple iOS 26 / macOS Tahoe Accessibility](https://www.apple.com/macos/feature-availability/)
- [WCAG criteria reference](references/WCAG.md)
- [Accessibility code patterns](references/A11Y-PATTERNS.md)
- [ARIA 1.3 §5.2.8 Name From (característica del role model, no un atributo)](https://www.w3.org/TR/wai-aria-1.3/#namefrom)
- [ARIA 1.3 ARIANotifyMixin (§10.2)](https://w3c.github.io/aria/#ARIANotifyMixin)
- [shadcn/ui Questionnaire (v4.19.0)](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.19.0)
- Cross-ref: `taste-skill` (design tokens), `apple-experience` (motion + reduced-motion)
