---
name: web-design-guidelines
description: Review UI code for Web Interface Guidelines compliance. Use when asked to "review my UI", "check accessibility", "audit design", "review UX", or "check my site against best practices".
trigger: "cuando revises UI, accesibilidad, UX, o compliance con Web Interface Guidelines"
scope: frontend
auto_invoke:
  - "revisar UI/UX"
  - "auditar accesibilidad"
  - "verificar best practices de diseno"
  - "revisar compliance web guidelines"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, WebFetch
metadata:
  author: vercel
  customized_by: cryptoduels-team
  last_refresh: 2026-05-30
  argument-hint: <file-or-pattern>
---

> Verificado: 2026-05-30 — Refresh Q2 2026. Vercel WIG agent skill activo desde 2026-01-12; WCAG 3.0 Working Draft (Mar 2026) — sigue siendo WCAG 2.2 AA el estándar legal aplicable. WCAG 2.2 aprobado también como ISO/IEC 40500:2025 (dic 2024). European Accessibility Act en vigor desde Jun 2025 (EU).

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/component-architecture.md` — load only when reviewing or designing component architecture patterns (generic baseline — convenciones CryptoDuels en SKILL.md tienen prioridad)
> - `references/design-tokens.md` — load only when working with design tokens or theming (generic baseline — convenciones CryptoDuels en SKILL.md tienen prioridad)
> - `references/theming-architecture.md` — load only when designing or auditing the theming system (generic baseline — convenciones CryptoDuels en SKILL.md tienen prioridad)
>
> - `references/native-dialog-popover.md` — load only when reviewing or implementing modals, dialogs, or popovers (native `<dialog>` vs Radix vs custom; Popover API)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Web Interface Guidelines

Review files for compliance con Web Interface Guidelines (Vercel WIG + WCAG 2.2 AA + WIG 2026 deltas). Las reglas core estan inlineadas abajo; para el set completo, hacer WebFetch del source URL.

## Estado de los estandares (2026-05)

| Estandar | Version vigente | Status | Que aplicar |
|----------|----------------|--------|-------------|
| **WCAG 2.2** | Recommendation (Oct 2023) · ISO/IEC 40500:2025 | Legal AA en EU/USA | OBLIGATORIO — usar como baseline |
| **WCAG 3.0** | Working Draft (Mar 2026) | Borrador — final ~2028-2030 | Watch-only, no migrar |
| **Vercel WIG** | Living spec, agent skill (Jan 2026) | Activo | Aplicar todas las reglas |
| **Apple HIG / Liquid Glass** | iOS 26 (WWDC 2025) | WWDC 2026 anadira intensity slider + dev customization | Inspiracion para web, no estandar |
| **Material 3 Expressive** | May 2025 (Android 16, QPR1 Sep 2025) | Mostly rolled out Dec 2025 | Conceptos aplicables (motion physics, shape morphing) |

## 10 Reglas Core (priority checklist)

### 1. Anchors vs Buttons
- `<a>` navega a otra pagina/URL. `<button>` ejecuta una accion.
- Nunca usar `<div onClick>` como sustituto de ninguno de los dos.

### 2. Feedback inmediato
- Toda interaccion (click, submit, toggle) debe producir feedback visible en <100ms.
- Si la operacion tarda, mostrar spinner/skeleton inmediatamente, no despues.
- Submit: keep enabled hasta que la submission empiece; despues disable + spinner + idempotency key (evita double-submits).

### 3. Transiciones para cambios de estado
- Usar CSS transitions de 150-300ms para cambios de layout, visibilidad y color.
- Evitar transiciones >500ms (se sienten lentas) y <100ms (imperceptibles).
- **`transition: all` PROHIBIDO** — siempre especificar propiedades (`transition: opacity 150ms ease, transform 200ms ease`). `all` afecta propiedades inesperadas y rompe el presupuesto de animación. Cross-ref: `taste-skill`.
- **Animation preference order**: CSS > Web Animations API > JS libs (`motion/react` v12+, GSAP). GPU-accelerated only (`transform`, `opacity`). Cross-ref: `apple-experience` para `motion/react` rebrand.
- Animaciones cancelables por user input (interruptible).

### 4. Respetar prefers-reduced-motion
- Envolver animaciones en `@media (prefers-reduced-motion: no-preference)`.
- Transiciones de opacidad y color son aceptables incluso con motion reducido.

### 5. Hover no es descubrimiento
- No esconder funcionalidad detras de hover — los usuarios moviles no tienen hover.
- Tooltips y menus contextuales deben tener alternativa accesible (focus, long-press).

### 6. Focus visible en todo elemento interactivo (WCAG 2.4.7 + 2.4.11)
- Usar `:focus-visible` (no `:focus`) para el outline de enfoque — evita distraer pointer users.
- Nunca `outline: none` sin reemplazo visible. Contraste minimo 3:1 para el indicador.
- **shadcn focus ring: `ring-2` mínimo** — `ring-1` (1px) falla WCAG 1.4.11 (non-text contrast 3:1). Cambiar `ring-1` → `ring-2` en todos los componentes shadcn customizados. Cross-ref: `accessibility#shadcn-focus-ring`.
- **WCAG 2.2 — 2.4.11 Focus Not Obscured**: el elemento focuseado NO puede quedar tapado por sticky headers, modals, o cookie banners.
- Manage focus: focus traps en modals, mover y devolver focus segun WAI-ARIA Patterns.

### 7. Truncar texto con ellipsis
- Texto largo → `text-overflow: ellipsis` + `overflow: hidden` + `white-space: nowrap`.
- Para multi-linea: `-webkit-line-clamp`. Nunca cortar texto a medio caracter.

### 8. Scroll containers con indicadores
- Si el contenido se desborda, mostrar sombra/gradiente o scrollbar visible.
- El usuario debe saber que hay mas contenido sin necesidad de intentar scroll.

### 9. Touch targets — 24x24 desktop / 44x44 mobile (WCAG 2.5.8 + WIG)
- **WCAG 2.5.8 (AA, 2.2)**: minimo 24x24 CSS px para targets en general.
- **WIG mobile**: minimo 44x44px en mobile (tactil). Match visual & hit targets; si visual <24px, expandir hit area con padding.
- **`<input>` font-size >= 16px en mobile** — previene auto-zoom de iOS Safari al hacer focus.

### 10. Contraste minimo 4.5:1 para texto (WCAG 1.4.3 AA)
- Texto normal (<24px): ratio 4.5:1 minimo.
- Texto grande (>=24px o >=19px bold): ratio 3:1 minimo.
- Elementos interactivos y graficos: ratio 3:1 minimo (WCAG 1.4.11).

## WCAG 2.2 nuevos criterios (verificar siempre)

WCAG 2.2 (Recommendation Oct 2023) anadio 9 criterios sobre 2.1. Los 3 mas relevantes para review:

| Criterio | Nivel | Que verificar |
|----------|-------|---------------|
| **2.4.11 Focus Not Obscured** | AA | Sticky headers/modals/banners no tapan el elemento focuseado |
| **2.5.7 Dragging Movements** | AA | Toda accion con drag tiene alternativa single-pointer (click, tap). Aplica a sliders, drag-to-reorder, swipe gestures |
| **2.5.8 Target Size (Minimum)** | AA | Targets >= 24x24 CSS px (excepciones: inline en texto, default UA, esencial) |
| **3.3.7 Redundant Entry** | A | No pedir info que el usuario ya proporcionó en el mismo flujo (ej. wallet deposit en 2 pasos: no re-pedir importe) |
| **3.3.8 Accessible Authentication** | AA | Ningún paso de autenticación puede requerir una prueba cognitiva (memorizar códigos, resolver CAPTCHAs) sin alternativa. SIWE es válido — firma criptográfica delegada al wallet, no es prueba cognitiva |

## Vercel WIG — reglas adicionales (Jan 2026 agent skill)

Mas alla de las 10 core, WIG enfatiza:

### Accesibilidad
- **Keyboard works everywhere**: todos los flujos operables con teclado, siguen WAI-ARIA Authoring Patterns.
- **Async updates announced**: usar `aria-live="polite"` para toasts y validacion inline.
- **Locale-aware shortcuts**: internacionalizar atajos de teclado (no QWERTY-only).

### Forms
- **Enter submits**: cuando un text input esta focuseado, Enter submit si es el unico control. Si hay varios, aplica al ultimo.
- **Textarea**: Cmd/Ctrl+Enter submit; Enter inserta newline.
- **Labels everywhere**: cada control con `<label>` o asociado a uno (assistive tech).

### Copywriting (WIG brand)
- Active voice ("Install the CLI", no "The CLI will be installed").
- Numerals para counts ("8 deployments", no "eight").
- Currency consistente: 0 decimales O 2 decimales en un mismo contexto, nunca mezclar.

## Native `<dialog>` y Popover API

> Detalle completo de patrones y código en `references/native-dialog-popover.md`. Cross-ref: `accessibility` para ARIA depth y Radix patterns.

Regla de selección:

| Caso | Elemento |
|------|----------|
| Modal que bloquea (confirmación, wallet, duel accept) | `<dialog showModal()>` |
| Panel no modal, notification lateral | `<dialog show()>` |
| Dropdown, menú contextual, tooltip (light-dismiss) | `popover="auto"` o Radix |
| Confirmación crítica (depósito, aceptar duelo) | `<dialog>` con `role="alertdialog"` |

- `showModal()` gestiona automáticamente: foco, ESC, backdrop, top layer (sin z-index wars).
- **W3C APA WG (2025)**: focus trap manual en `<dialog>` es **consejo obsoleto** — Tab puede salir al navegador, lo que es correcto y accesible. Radix Dialog sigue gestionando el trap internamente; no tocar.
- Contenido de fondo: aplicar `inert` al contenedor principal al abrir un modal.
- **NUNCA** `<div role="dialog">` + JS focus trap manual si se puede usar `<dialog>` o Radix.
- Añadir a la tabla de AI Slop Traps: "Custom modal w/ div + z-index" → `<dialog showModal()>`.

## INP — Performance signal

INP (Interaction to Next Paint) reemplazó a FID como Core Web Vital en 2024. **Threshold**: <200ms good, >500ms poor.
Toda interacción en CryptoDuels (click "Aceptar duelo", abrir wallet, seleccionar tier) debe responder en <200ms al primer paint.

Datos HTTP Archive 2025: **<25% de sitios** mantiene tareas de main thread <50ms (budget recomendado por tarea). Culpables habituales en Next.js: hidratación de React 19, scripts de terceros, DOM >1.500 nodos. Solución: diferir scripts no críticos con Partytown/Worker; fragmentar long tasks con `scheduler.yield()`.
Cross-ref: ver `core-web-vitals` skill para diagnóstico y fixes.

## Reglas adicionales Q2 2026 (WIG net-new)

### Grid y espaciado (8pt/4pt)
- Padding y margin SOLO en múltiplos de 4: `p-1(4px) p-2(8px) p-3(12px) p-4(16px) p-6(24px)`.
- NUNCA valores arbitrarios de espaciado (`p-[13px]`, `mt-[7px]`). Cross-ref: `taste-skill#8pt-grid`.

### Tipografía
- **Tabular numbers** para cifras comparativas (amounts, stats, timers): `font-variant-numeric: tabular-nums` o `font-geist-mono`. Evita el "baile" visual en counters.
- **`text-wrap: balance`** en headings de 1-3 líneas — evita líneas huérfanas. `text-wrap: pretty` para párrafos.
- **Comillas tipográficas** — preferir `" "` sobre comillas rectas en copy visible al usuario.

### Rendering y dark mode
- `color-scheme: dark` en `<html>` para dark themes — alinea scrollbars, inputs nativos y UI del browser. NO solo cambiar colores del body.
- `<meta name="theme-color">` debe coincidir con el background de la página — evita barra del browser de color distinto en móvil.
- **Gradient banding**: evitar `background: linear-gradient(..., black)`. Usar máscaras CSS o `background-image` con curvas de Bezier para fundidos suaves a negro.

### Interacciones
- **`touch-action: manipulation`** en todos los elementos interactivos táctiles — elimina el delay de 300ms por double-tap zoom en iOS.
- **Optimistic updates**: actualizar UI inmediatamente si el éxito es probable, reconciliar en la respuesta del servidor. En fallo: mostrar error + rollback o ventana de Undo.
- **Restaurar scroll position** en back/forward navigation. Aplica a listas de duelos, historial, lobby.
- **Redundant status cues**: NO depender solo del color para comunicar estado (error, éxito, advertencia) — siempre acompañar con icono o texto. Cross-ref: `accessibility`.

### Locale y formatos
- Fechas, horas, números y moneda formateados según el locale del usuario. Usar `Intl.NumberFormat`, `Intl.DateTimeFormat`.
- **USDC amounts** (crítico CryptoDuels): `BigInt → string → Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })`. NUNCA `parseFloat(formatUnits(...)).toFixed(2)`.

### AI Slop Traps (anti-patterns de generación AI)
Patrones que el AI genera por defecto y que NUNCA deben llegar a PR. Cross-ref: `soft-skill#ai-slop-traps`.

| Trap | Síntoma | Fix |
|------|---------|-----|
| shadcn vanilla | `border-neutral-200 rounded-lg bg-card` sin customizar | Customizar con tokens del proyecto |
| Font genérica | Plus Jakarta Sans, Inter como titular | Usar `font-outfit` para headings o justificar alternativa |
| Hex literals | `bg-[#131316]`, `text-[#a1a1aa]` | Token semántico (`bg-background-subtle`) |
| `transition: all` | `className="transition-all duration-200"` | Especificar propiedad |
| `ring-1` focus | shadcn default `focus-visible:ring-1` | Cambiar a `ring-2` |
| `h-screen` | Layout wrapper con `h-screen` | `min-h-[100dvh]` |
| Lucide icons | `import { X } from 'lucide-react'` | `import { X } from '@phosphor-icons/react'` |
| Custom modal w/ div | `<div role="dialog" z-index:9999>` + JS focus trap manual | `<dialog showModal()>` — browser gestiona foco, ESC, top layer |

## Pre-Commit Review Checklist

Ejecutar antes de cada PR que toque UI. Si algún item falla → NO mergear sin fix. Anti-pattern: enviar PR sin pasar este checklist. Recomendar `react-doctor` skill (score floor 100).

- [ ] No hay `transition: all` — las transiciones especifican propiedades
- [ ] No hay `h-screen` — layouts usan `min-h-[100dvh]`
- [ ] No hay hex literals (`bg-[#...]`, `text-[#...]`) — solo tokens semánticos
- [ ] No hay `ring-1` en focus rings de shadcn — debe ser `ring-2`
- [ ] No hay imports de `lucide-react` o FontAwesome — solo `@phosphor-icons/react` (Light)
- [ ] No hay barrel imports (`from '@/components'`) — import directo desde archivo fuente
- [ ] Inputs en mobile tienen `font-size >= 16px` (previene auto-zoom iOS)
- [ ] Touch targets: 44×44px en mobile, 24×24px mínimo en desktop
- [ ] Amounts de USDC usan `BigInt + Intl.NumberFormat` (NUNCA `parseFloat` + `toFixed`)
- [ ] Lenguaje P2P verificado: cero usos de "bet", "gamble", "wager", "casino"
- [ ] Colores en modo oscuro verificados (no solo en light) — paridad dark mode
- [ ] Elementos interactivos tienen label accesible (`aria-label` o `<label>`)
- [ ] Formularios: Enter submits, labels en cada input, idempotency key en TXs
- [ ] Animaciones respetan `prefers-reduced-motion`
- [ ] INP estimado <200ms para las interacciones más frecuentes del flow

## Guidelines Source (set completo, fresh)

WIG es living spec — fetch antes de cada review serio:

```
https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md
```

```bash
# Instalable como agent skill (oficial Vercel, desde Jan 2026)
curl -fsSL https://vercel.com/design/guidelines/install | bash
```

Use WebFetch para obtener las reglas mas recientes.

## How It Works

1. Aplicar las 10 reglas core + WCAG 2.2 nuevos + WIG adicionales como checklist
2. Opcionalmente, fetch del source URL para reglas adicionales
3. Read the specified files (or prompt user for files/pattern)
4. Check against all rules + INP impact
5. Output findings en formato terse `file:line` con criterio violado (ej. `WCAG 2.5.8`, `WIG-focus-visible`)

## Usage

When a user provides a file or pattern argument:
1. Read the specified files
2. Apply rules above + fetched WIG if available
3. Output findings using terse `file:line:rule` format

If no files specified, ask the user which files to review.

## CryptoDuels Convention Checklist

Adicional a las reglas core, verificar en cada review:

| Convencion | Correcto | Incorrecto |
|------------|----------|------------|
| Icons | `@phosphor-icons/react` (Light) | `lucide-react`, FontAwesome, Material |
| Toasts | `sileo` / Sileo (con `aria-live="polite"`) | `sonner`, `react-toastify`, `react-hot-toast` |
| Layout height | `min-h-[100dvh]` | `h-screen` (iOS Safari bug) |
| Input mobile | `font-size >= 16px` | <16px (causa auto-zoom iOS) |
| Touch targets | 44x44 mobile / 24x24 min desktop | <24px sin padding hit-area |
| Fonts | `font-outfit` (headings), `font-geist-sans` (body), `font-geist-mono` (code) | Otros fonts sin justificacion |
| Imports | Importar desde archivo fuente directo | Barrel imports (`from '@/components'`) |
| USDC | `BigInt`, `formatUnits`/`parseUnits` de viem, 6 decimales | `parseFloat`, `toFixed`, `Number()` |
| Lenguaje P2P | "duel/challenge/entry fee/prize pool" | "bet/gamble/wager/casino" |
| Colors | Tokens (`bg-background-subtle`) | Hex literales (`bg-[#131316]`) |
| Submit buttons | Idempotency key + spinner durante in-flight | Disable instantaneo sin idempotency |

## Contexto CryptoDuels — areas criticas de review

| Area | Reglas que pesan mas |
|------|---------------------|
| **Lobby** (lista de duelos) | Touch targets 44px (mobile gaming), `aria-live` para nuevos duelos, scroll indicators, focus visible en cards |
| **Duel** (durante partida) | Feedback <100ms en cada accion, animations interruptibles, prefers-reduced-motion para coin flip/dice, INP <200ms |
| **Wallet** (deposit/withdraw) | Form: Enter submit, idempotency key en tx, labels en cada input, USDC formato correcto |
| **Landing** | Hover NO es descubrimiento (CTAs visibles), copy active voice, numerals para stats, contraste 4.5:1 en hero text |
| **Modals** (Tanto, confirmation) | Usar `<dialog showModal()>` o Radix Dialog — NO custom `<div>` con z-index; `role="alertdialog"` para confirmaciones de duelo/depósito; `inert` en fondo al abrir |

## Cross-References

| Skill | Relacion | Cuando leer |
|-------|----------|-------------|
| `accessibility` | WCAG 2.2 deep-dive, `ring-2` fix, Radix Select bug #10074, screen-reader testing | Auditoria a11y completa |
| `taste-skill` | 8pt/4pt grid, `transition: all` ban, 4-surface dark elevation, motion token system | Review de motion y spacing |
| `soft-skill` | AI Slop traps tabla, Plus Jakarta Sans anti-pattern, shadcn vanilla detection | Review de code generado por AI |
| `apple-experience` | `motion/react` v12 rebrand (antes Framer Motion), physics-based animations | Review de animaciones |
| `core-web-vitals` | INP diagnostico y optimizacion para Next.js 16 | Review con problemas de interactividad |
| `tailwind-v4-shadcn` | Design tokens, variantes CVA, componentes shadcn | Implementar los fixes del review |
| `framer-motion-game-animations` | `prefers-reduced-motion`, animaciones interruptibles en juegos | Review de componentes animados |
| `gsap-react` | GSAP en landing — animation preference order WIG | Review landing animations |
| `sileo-toast-notifications` | Toast con `aria-live="polite"` | Reemplazar Sonner/otros toasts |
| `landing-page-patterns` | Patrones visuales especificos de la landing | Review de marketing pages |
| `frontend-web3` | Componentes Web3: wallet, USDC BigInt, aprobaciones exact | Review de componentes de wallet/duel |
| `react-doctor` | Score floor 100 — ejecutar antes de PR como gate de calidad | Pre-merge quality gate |
| `qa-visual` | Visual QA con agent-browser para verificar fixes | Tras aplicar correcciones |
